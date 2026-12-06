'use strict';

const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const nodePath = require('path');
const runner = require('./runner');

const VIEW_TYPE = 'xeditor.editor';

function normalizeText(text) {
  return String(text == null ? '' : text).replace(/\r\n?/g, '\n');
}

function documentDirectory(document) {
  if (document.uri && document.uri.scheme === 'file') {
    return nodePath.dirname(document.uri.fsPath);
  }
  const folder = vscode.workspace.getWorkspaceFolder(document.uri);
  return folder ? folder.uri.fsPath : os.homedir();
}

class MixedEditorProvider {
  constructor(context) {
    this.context = context;
  }

  buildHtml(bootstrap, logoUri, mermaidUri, vizUri) {
    const file = nodePath.join(this.context.extensionPath, 'media', 'editor.html');
    let html = fs.readFileSync(file, 'utf8');
    const payload = Object.assign({}, bootstrap, {
      mermaidSrc: mermaidUri || '',
      vizSrc: vizUri || ''
    });
    const injection = '<script>window.__MIXED_VSCODE__ = ' +
      JSON.stringify(payload).replace(/</g, '\\u003c') + ';</script>';
    if (html.indexOf('<!-- __VSCODE_BOOTSTRAP__ -->') >= 0) {
      html = html.replace('<!-- __VSCODE_BOOTSTRAP__ -->', injection);
    } else {
      html = html.replace('<script>', injection + '\n<script>');
    }
    if (logoUri) html = html.replace('__MIXED_LOGO__', logoUri);
    return html;
  }

  async resolveCustomTextEditor(document, panel) {
    const webview = panel.webview;
    webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')]
    };

    const setting = vscode.workspace.getConfiguration('xeditor');
    const configuredPython = setting.get('pythonPath') || '';
    const resolved = await runner.resolvePython(configuredPython);

    const logoUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'logo.png')
    ).toString();
    const mermaidFile = nodePath.join(this.context.extensionPath, 'media', 'vendor', 'mermaid.min.js');
    const mermaidUri = fs.existsSync(mermaidFile)
      ? webview.asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, 'media', 'vendor', 'mermaid.min.js')
      ).toString()
      : '';
    const vizFile = nodePath.join(this.context.extensionPath, 'media', 'vendor', 'viz-global.js');
    const vizUri = fs.existsSync(vizFile)
      ? webview.asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, 'media', 'vendor', 'viz-global.js')
      ).toString()
      : '';
    webview.html = this.buildHtml({
      pythonPath: resolved.ok ? resolved.executable : '',
      pythonVersion: resolved.ok ? resolved.version : '',
      fileName: nodePath.basename(document.uri.fsPath || document.fileName || '')
    }, logoUri, mermaidUri, vizUri);

    let applying = false;
    let ready = false;
    let applyTimer = null;
    let pendingText = null;
    let lastWebviewText = normalizeText(document.getText());

    const applyNow = async (text) => {
      if (text === normalizeText(document.getText())) return;
      applying = true;
      try {
        const current = document.getText();
        const edit = new vscode.WorkspaceEdit();
        edit.replace(
          document.uri,
          new vscode.Range(document.positionAt(0), document.positionAt(current.length)),
          text
        );
        await vscode.workspace.applyEdit(edit);
      } catch (err) {
        console.error('[xeditor] 应用编辑失败', err);
      } finally {
        applying = false;
      }
    };

    const applyWebviewText = (text) => {
      pendingText = text;
      if (applyTimer) clearTimeout(applyTimer);
      applyTimer = setTimeout(async () => {
        applyTimer = null;
        const value = pendingText;
        pendingText = null;
        if (value !== null) await applyNow(value);
      }, 120);
    };

    const flushPending = async () => {
      if (applyTimer) {
        clearTimeout(applyTimer);
        applyTimer = null;
      }
      if (pendingText !== null) {
        const value = pendingText;
        pendingText = null;
        await applyNow(value);
      }
    };

    const postInit = () => {
      if (!ready) return;
      webview.postMessage({
        type: 'init',
        text: normalizeText(document.getText()),
        fileName: nodePath.basename(document.uri.fsPath || document.fileName || '')
      });
    };

    const apiHandler = async (message) => {
      const body = (() => {
        if (!message.body) return {};
        try {
          return typeof message.body === 'string' ? JSON.parse(message.body) : message.body;
        } catch (err) {
          return {};
        }
      })();
      const route = String(message.path || '').replace(/^\.?\//, '');
      const config = vscode.workspace.getConfiguration('xeditor');
      const runtimesFile = config.get('runtimesFile') || '';
      const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
      const workspaceRoot = workspaceFolder ? workspaceFolder.uri.fsPath : documentDirectory(document);
      const cwd = documentDirectory(document);

      if (route === 'api/python/info') {
        const info = await runner.resolvePython(config.get('pythonPath') || '');
        return {
          status: 200,
          body: {
            ok: true,
            executable: info.ok ? info.executable : '',
            version: info.ok ? info.version : '',
            error: info.ok ? '' : info.error
          }
        };
      }

      if (route === 'api/python/check') {
        const result = await runner.checkPython(body.python || config.get('pythonPath') || '');
        return { status: result.ok ? 200 : 400, body: result };
      }

      if (route === 'api/python/run') {
        const result = await runner.runPython(
          body.python || config.get('pythonPath') || '',
          body.code,
          cwd
        );
        return { status: 200, body: result };
      }

      if (route === 'api/scripts') {
        return {
          status: 200,
          body: runner.scriptsPayload(runtimesFile, workspaceRoot)
        };
      }

      if (route === 'api/script/run') {
        const result = await runner.runScript(body.lang, body.code, {
          configPath: runtimesFile,
          workspaceRoot: workspaceRoot,
          cwd: cwd
        });
        return { status: 200, body: result };
      }

      return { status: 404, body: { error: '未知接口：' + route } };
    };

    const disposable = webview.onDidReceiveMessage(async (message) => {
      if (!message || !message.type) return;

      if (message.type === 'ready') {
        ready = true;
        postInit();
        return;
      }

      if (message.type === 'edit' && typeof message.text === 'string') {
        const text = normalizeText(message.text);
        lastWebviewText = text;
        applyWebviewText(text);
        return;
      }

      if (message.type === 'save') {
        try {
          await flushPending();
          await document.save();
        } catch (err) {
          vscode.window.showErrorMessage('保存失败：' + err.message);
        }
        return;
      }

      if (message.type === 'api') {
        try {
          const result = await apiHandler(message);
          webview.postMessage({
            type: 'apiResult',
            id: message.id,
            status: result.status,
            body: result.body
          });
        } catch (err) {
          webview.postMessage({
            type: 'apiResult',
            id: message.id,
            status: 500,
            body: { error: err.message || String(err) }
          });
        }
      }
    });

    const changeSub = vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.document.uri.toString() !== document.uri.toString()) return;
      if (applying) return;
      const text = normalizeText(event.document.getText());
      if (text === lastWebviewText) return;
      lastWebviewText = text;
      webview.postMessage({ type: 'setText', text: text });
    });

    panel.onDidDispose(() => {
      if (applyTimer) clearTimeout(applyTimer);
      disposable.dispose();
      changeSub.dispose();
    });
  }
}

function activate(context) {
  require('./office-viewer').register(context);

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      VIEW_TYPE,
      new MixedEditorProvider(context),
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false
      }
    )
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('xeditor.open', async (uri) => {
      let target = uri;
      if (!target) {
        const editor = vscode.window.activeTextEditor;
        target = editor ? editor.document.uri : null;
      }
      if (!target) {
        vscode.window.showWarningMessage('请先打开一个 Markdown 文件');
        return;
      }
      try {
        await vscode.commands.executeCommand('vscode.openWith', target, VIEW_TYPE);
      } catch (err) {
        vscode.window.showErrorMessage('无法打开 xeditor：' + err.message);
      }
    })
  );
}

function deactivate() {
  runner.disposeRunners();
}

module.exports = {
  activate: activate,
  deactivate: deactivate
};
