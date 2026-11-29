'use strict';

const vscode = require('vscode');
const nodePath = require('path');
const mammoth = require('mammoth');
const XLSX = require('xlsx');

const VIEW_TYPE = 'xeditor.office';

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
  });
}

const STYLE = [
  ':root{color-scheme:light}',
  'html,body{margin:0;height:100%}',
  'body{background:#eef1f5;color:#1f2937;font-family:ui-sans-serif,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}',
  'header{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:10px;padding:8px 16px;background:#111827;color:#e5e7eb;border-bottom:1px solid #1f2937}',
  '.format{font:600 10px/1 ui-monospace,Consolas,monospace;letter-spacing:.08em;text-transform:uppercase;background:#1f2937;border:1px solid #374151;border-radius:999px;padding:4px 8px;color:#93c5fd;white-space:nowrap}',
  '.file{font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.hint{margin-left:auto;font-size:11px;color:#9ca3af;white-space:nowrap}',
  'main{padding:24px 20px 60px}',
  '.page{max-width:1000px;margin:0 auto}',
  '.docx{background:#fff;border:1px solid #d8dee9;border-radius:8px;padding:42px 52px;box-shadow:0 8px 30px rgba(15,23,42,.08);line-height:1.75;font-size:15px;color:#1f2937;word-wrap:break-word}',
  '.docx h1,.docx h2,.docx h3,.docx h4{margin:1.2em 0 .5em;line-height:1.35;color:#111827}',
  '.docx h1{font-size:26px}.docx h2{font-size:21px}.docx h3{font-size:17px}',
  '.docx p{margin:.7em 0}',
  '.docx table{border-collapse:collapse;width:100%;margin:1em 0;font-size:13.5px}',
  '.docx td,.docx th{border:1px solid #d1d5db;padding:6px 9px;vertical-align:top}',
  '.docx img{max-width:100%;height:auto}',
  '.docx a{color:#2563eb;text-decoration:none}',
  '.docx .empty,.empty{color:#6b7280}',
  '.sheet{background:#fff;border:1px solid #d8dee9;border-radius:8px;margin:0 0 18px;overflow:hidden;box-shadow:0 8px 30px rgba(15,23,42,.06)}',
  '.sheet h2{margin:0;padding:8px 14px;background:#f3f6fa;border-bottom:1px solid #d8dee9;font-size:12.5px;color:#334155;font-weight:600}',
  '.sheet-scroll{overflow:auto;max-height:70vh}',
  '.sheet table{border-collapse:collapse;font-size:12.5px;min-width:100%}',
  '.sheet td,.sheet th{border:1px solid #e2e8f0;padding:4px 8px;white-space:nowrap}',
  '.sheet tr:first-child td{background:#f8fafc;font-weight:600}',
  '.error{background:#fff;border:1px solid #fecaca;border-radius:8px;padding:28px 32px;color:#991b1b;box-shadow:0 8px 30px rgba(15,23,42,.06)}',
  '.error strong{display:block;margin-bottom:8px;font-size:15px}',
  '.error p{margin:0;font-size:13px;line-height:1.6;word-break:break-word}'
].join('');

function buildHtml(fileName, format, body) {
  const title = escapeHtml(fileName);
  return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:;">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
    '<title>' + title + '</title><style>' + STYLE + '</style></head><body>' +
    '<header><span class="format">' + escapeHtml(format) + '</span>' +
    '<span class="file">' + title + '</span>' +
    '<span class="hint">只读预览 · 内置渲染</span></header>' +
    '<main><div class="page">' + body + '</div></main></body></html>';
}

async function renderDocx(bytes) {
  const result = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) });
  const value = String(result.value || '').trim();
  return '<article class="docx">' +
    (value || '<p class="empty">文档没有可显示的正文内容。</p>') + '</article>';
}

function renderWorkbook(bytes) {
  const workbook = XLSX.read(Buffer.from(bytes), { type: 'buffer', cellDates: true });
  const names = workbook.SheetNames || [];
  if (!names.length) throw new Error('工作簿中没有工作表');
  return names.map(function (name) {
    let html = XLSX.utils.sheet_to_html(workbook.Sheets[name], { editable: false });
    const matched = /<table[\s\S]*?<\/table>/i.exec(html);
    if (matched) html = matched[0];
    return '<section class="sheet"><h2>' + escapeHtml(name) + '</h2>' +
      '<div class="sheet-scroll">' + html + '</div></section>';
  }).join('');
}

function formatLabel(ext) {
  if (ext === '.docx') return 'Word · DOCX';
  if (ext === '.xlsx') return 'Excel · XLSX';
  if (ext === '.xls') return 'Excel · XLS';
  return 'Office';
}

class OfficeViewerProvider {
  openCustomDocument(uri) {
    return { uri: uri, dispose: function () {} };
  }

  async resolveCustomEditor(document, panel) {
    panel.webview.options = { enableScripts: false };
    const uri = document.uri;
    const fileName = nodePath.basename(uri.fsPath || uri.path || '');
    const ext = nodePath.extname(fileName).toLowerCase();
    const label = formatLabel(ext);
    try {
      const bytes = await vscode.workspace.fs.readFile(uri);
      let body;
      if (ext === '.docx') {
        body = await renderDocx(bytes);
      } else if (ext === '.xlsx' || ext === '.xls') {
        body = renderWorkbook(bytes);
      } else {
        throw new Error('不支持的文件类型：' + (ext || '未知'));
      }
      panel.webview.html = buildHtml(fileName, label, body);
    } catch (err) {
      const message = (err && err.message) || String(err);
      panel.webview.html = buildHtml(
        fileName,
        label,
        '<div class="error"><strong>无法预览该文件</strong><p>' + escapeHtml(message) + '</p></div>'
      );
    }
  }
}

function register(context) {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(VIEW_TYPE, new OfficeViewerProvider(), {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: false
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('xeditor.openOffice', async (uri) => {
      let target = uri;
      if (!target) {
        const editor = vscode.window.activeTextEditor;
        target = editor ? editor.document.uri : null;
      }
      if (!target) {
        vscode.window.showWarningMessage('请先选择一个 Office 文件');
        return;
      }
      try {
        await vscode.commands.executeCommand('vscode.openWith', target, VIEW_TYPE);
      } catch (err) {
        vscode.window.showErrorMessage('无法打开 xeditor Office：' + err.message);
      }
    })
  );
}

module.exports = {
  register: register,
  VIEW_TYPE: VIEW_TYPE
};
