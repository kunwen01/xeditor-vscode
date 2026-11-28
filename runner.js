'use strict';

const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PROBE = 'import sys, platform; print(sys.executable); print(platform.python_version())';

const DEFAULT_RUNNERS = {
  bash: {
    label: 'Bash',
    aliases: ['sh', 'shell'],
    command: ['bash', '-c', '{code}'],
    timeout: 120
  },
  powershell: {
    label: 'PowerShell',
    aliases: ['ps1', 'ps'],
    command: ['powershell', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', '{tmpfile}'],
    extension: '.ps1',
    bom: true,
    prefix: '$OutputEncoding = [Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n',
    timeout: 120
  },
  pwsh: {
    label: 'PowerShell 7',
    aliases: ['pwsh'],
    command: ['pwsh', '-NoProfile', '-NonInteractive', '-File', '{tmpfile}'],
    extension: '.ps1',
    bom: true,
    prefix: '$OutputEncoding = [Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n',
    timeout: 120
  },
  cmd: {
    label: 'CMD',
    aliases: ['bat'],
    command: ['cmd', '/D', '/Q', '/C', '{tmpfile}'],
    extension: '.bat',
    prefix: '@echo off\nchcp 65001>nul\n',
    timeout: 120
  },
  node: {
    label: 'Node.js',
    aliases: ['js', 'javascript'],
    command: ['node', '{tmpfile}'],
    extension: '.js',
    timeout: 120
  }
};

const WORKER_SOURCE = String.raw`
import sys, json, io, contextlib, traceback, platform, time

def _no_input(prompt=''):
    raise EOFError('input() 在本地运行模式下不可用')

namespace = {'__name__': '__main__', 'input': _no_input}

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    try:
        request = json.loads(line)
    except Exception:
        continue
    code = request.get('code', '')
    out = io.StringIO()
    err = io.StringIO()
    error = ''
    started = time.perf_counter()
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            exec(compile(code, '<editor>', 'exec'), namespace, namespace)
    except BaseException:
        error = traceback.format_exc()
    payload = {
        'stdout': out.getvalue(),
        'stderr': err.getvalue(),
        'error': error,
        'ms': int((time.perf_counter() - started) * 1000),
        'executable': sys.executable,
        'version': platform.python_version(),
    }
    sys.__stdout__.write(json.dumps(payload, ensure_ascii=False) + '\n')
    sys.__stdout__.flush()
`;

let pythonCache = { key: null, result: null };
const workers = new Map();

function capture(exe, args, timeoutMs) {
  return new Promise((resolve) => {
    let proc;
    try {
      proc = spawn(exe, args, { windowsHide: true });
    } catch (err) {
      resolve({ ok: false, stdout: '', stderr: '', error: err.message });
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { proc.kill(); } catch (err) { /* ignore */ }
      resolve({ ok: false, stdout: stdout, stderr: stderr, error: '执行超时' });
    }, timeoutMs || 15000);
    proc.stdout.setEncoding('utf8');
    proc.stderr.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => { stdout += chunk; });
    proc.stderr.on('data', (chunk) => { stderr += chunk; });
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, stdout: stdout, stderr: stderr, error: err.message });
    });
    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: code === 0,
        stdout: stdout,
        stderr: stderr,
        error: code === 0 ? '' : (stderr.trim() || ('退出码 ' + code))
      });
    });
  });
}

async function resolvePython(preferred) {
  const key = preferred || '';
  if (pythonCache.key === key && pythonCache.result) return pythonCache.result;

  const candidates = [];
  if (preferred) {
    candidates.push(preferred);
  } else {
    candidates.push('python', 'python3');
    if (process.platform === 'win32') candidates.push('py');
  }

  for (const exe of candidates) {
    const args = exe === 'py' ? ['-3', '-c', PROBE] : ['-c', PROBE];
    const result = await capture(exe, args, 15000);
    if (result.ok) {
      const lines = result.stdout.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
      const resolved = {
        ok: true,
        executable: lines[0] || exe,
        version: lines[1] || '',
        requested: exe
      };
      pythonCache = { key: key, result: resolved };
      return resolved;
    }
  }

  const failed = {
    ok: false,
    executable: '',
    version: '',
    error: '未找到可用的 Python，请设置 mixedEditor.pythonPath'
  };
  pythonCache = { key: key, result: failed };
  return failed;
}

async function checkPython(target) {
  const resolved = await resolvePython(target || '');
  if (!resolved.ok) return { ok: false, error: resolved.error };
  return { ok: true, executable: resolved.executable, version: resolved.version };
}

class PythonWorker {
  constructor(executable, cwd) {
    this.executable = executable;
    this.cwd = cwd;
    this.pending = null;
    this.queue = Promise.resolve();
    this.buffer = '';
    this.deadError = '';
    this.proc = spawn(executable, ['-u', '-c', WORKER_SOURCE], {
      cwd: cwd,
      windowsHide: true,
      env: Object.assign({}, process.env, {
        PYTHONIOENCODING: 'utf-8',
        PYTHONUTF8: '1'
      })
    });
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => this._onData(chunk));
    this.proc.stderr.setEncoding('utf8');
    this.proc.stderr.on('data', () => {});
    this.proc.on('error', (err) => this._fail('无法启动 Python：' + err.message));
    this.proc.on('close', () => this._fail('Python 进程已退出'));
  }

  _onData(chunk) {
    this.buffer += chunk;
    let index = this.buffer.indexOf('\n');
    while (index >= 0) {
      const line = this.buffer.slice(0, index).trim();
      this.buffer = this.buffer.slice(index + 1);
      index = this.buffer.indexOf('\n');
      if (!line) continue;
      let payload = null;
      try {
        payload = JSON.parse(line);
      } catch (err) {
        continue;
      }
      if (this.pending) {
        const pending = this.pending;
        this.pending = null;
        clearTimeout(pending.timer);
        pending.resolve(payload);
      }
    }
  }

  _fail(message) {
    if (this.pending) {
      const pending = this.pending;
      this.pending = null;
      clearTimeout(pending.timer);
      pending.resolve({
        stdout: '', stderr: '', error: message, ms: 0,
        executable: this.executable, version: ''
      });
    }
    if (this.proc && (this.proc.exitCode !== null || this.proc.killed)) {
      this.deadError = message;
    }
  }

  alive() {
    return this.proc && this.proc.exitCode === null && !this.proc.killed;
  }

  run(code, timeoutMs) {
    this.queue = this.queue.then(() => new Promise((resolve) => {
      if (!this.alive()) {
        resolve({
          stdout: '', stderr: '',
          error: this.deadError || 'Python 进程不可用',
          ms: 0, executable: this.executable, version: ''
        });
        return;
      }
      const limit = timeoutMs || 120000;
      this.pending = {
        resolve: resolve,
        timer: setTimeout(() => {
          if (!this.pending) return;
          const pending = this.pending;
          this.pending = null;
          this.kill();
          pending.resolve({
            stdout: '', stderr: '',
            error: '执行超时（' + Math.round(limit / 1000) + ' 秒）',
            ms: limit, executable: this.executable, version: ''
          });
        }, limit)
      };
      try {
        this.proc.stdin.write(JSON.stringify({ code: code }) + '\n');
      } catch (err) {
        if (this.pending) {
          const pending = this.pending;
          this.pending = null;
          clearTimeout(pending.timer);
          pending.resolve({
            stdout: '', stderr: '',
            error: '写入 Python 进程失败：' + err.message,
            ms: 0, executable: this.executable, version: ''
          });
        }
      }
    }));
    return this.queue;
  }

  kill() {
    try {
      if (this.proc && this.proc.exitCode === null) this.proc.kill();
    } catch (err) { /* ignore */ }
  }
}

async function runPython(requested, code, cwd) {
  if (typeof code !== 'string') {
    return { stdout: '', stderr: '', error: 'code 必须是字符串', ms: 0 };
  }
  const resolved = await resolvePython(requested || '');
  if (!resolved.ok) {
    return { stdout: '', stderr: '', error: resolved.error, ms: 0 };
  }
  const workdir = cwd || process.cwd();
  const key = resolved.executable + '|' + workdir;
  let worker = workers.get(key);
  if (!worker || !worker.alive()) {
    worker = new PythonWorker(resolved.executable, workdir);
    workers.set(key, worker);
  }
  return worker.run(code, 120000);
}

let runnerCache = { signature: null, data: null };

function loadRunners(configPath, workspaceRoot) {
  let file = configPath || '';
  if (file && !path.isAbsolute(file)) {
    file = path.join(workspaceRoot || '', file);
  }
  if (!file) {
    const workspaceFile = workspaceRoot ? path.join(workspaceRoot, 'runtimes.json') : '';
    if (workspaceFile && fs.existsSync(workspaceFile)) file = workspaceFile;
    else file = path.join(__dirname, 'runtimes.json');
  }

  try {
    const stat = fs.statSync(file);
    const signature = file + '|' + stat.mtimeMs;
    if (runnerCache.signature === signature && runnerCache.data) return runnerCache.data;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const data = raw && raw.runners ? raw.runners : raw;
    if (data && typeof data === 'object') {
      runnerCache = { signature: signature, data: data };
      return data;
    }
  } catch (err) { /* use defaults */ }

  return DEFAULT_RUNNERS;
}

function buildRunnerIndex(configPath, workspaceRoot) {
  const runners = loadRunners(configPath, workspaceRoot);
  const index = {};
  Object.keys(runners).forEach((key) => {
    const config = runners[key];
    if (!config || typeof config !== 'object') return;
    if (!Array.isArray(config.command) || !config.command.length) return;
    const aliases = [key].concat(Array.isArray(config.aliases) ? config.aliases : []);
    aliases.forEach((alias) => {
      if (alias) index[String(alias).toLowerCase()] = { key: key, config: config };
    });
  });
  return index;
}

function commandAvailable(config) {
  const command = config && config.command;
  if (!Array.isArray(command) || !command.length || typeof command[0] !== 'string') {
    return [false, '未配置运行命令'];
  }
  const exe = command[0];
  if (/[{}]/.test(exe)) return [false, '命令模板无效'];
  if (path.isAbsolute(exe)) {
    return fs.existsSync(exe) ? [true, ''] : [false, '未找到: ' + exe];
  }
  const finder = process.platform === 'win32' ? 'where' : 'which';
  const result = spawnSync(finder, [exe], { encoding: 'utf8', windowsHide: true });
  return result.status === 0 ? [true, ''] : [false, '未找到命令: ' + exe];
}

function scriptsPayload(configPath, workspaceRoot) {
  const index = buildRunnerIndex(configPath, workspaceRoot);
  const collected = {};
  Object.keys(index).forEach((alias) => {
    const entry = index[alias];
    if (!collected[entry.key]) {
      const availability = commandAvailable(entry.config);
      collected[entry.key] = {
        lang: entry.key,
        label: entry.config.label || entry.key,
        aliases: [],
        available: availability[0],
        error: availability[1]
      };
    }
    collected[entry.key].aliases.push(alias);
  });
  Object.keys(collected).forEach((key) => {
    collected[key].aliases = Array.from(new Set(collected[key].aliases)).sort();
  });
  return { ok: true, runners: Object.keys(collected).map((key) => collected[key]) };
}

function runScript(lang, code, options) {
  const settings = options || {};
  const index = buildRunnerIndex(settings.configPath, settings.workspaceRoot);
  const found = index[String(lang || '').toLowerCase()];
  if (!found) {
    return Promise.resolve({
      stdout: '', stderr: '', error: '未配置该脚本语言：' + lang, ms: 0, lang: lang
    });
  }

  const key = found.key;
  const config = found.config;
  const availability = commandAvailable(config);
  if (!availability[0]) {
    return Promise.resolve({
      stdout: '', stderr: '', error: availability[1], ms: 0, lang: key
    });
  }

  const content = (config.prefix || '') + code;
  const command = config.command.map((item) => String(item));
  const needsFile = command.some((item) => item.indexOf('{tmpfile}') !== -1);
  const timeoutMs = (Number(config.timeout) || 120) * 1000;
  const cwd = settings.cwd || settings.workspaceRoot || process.cwd();
  let tempDir = null;
  let argv = [];
  let inputData = null;

  try {
    if (needsFile) {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mixed-script-'));
      const suffix = config.extension || '.tmp';
      const file = path.join(tempDir, 'script' + suffix);
      if (config.bom) fs.writeFileSync(file, '\uFEFF' + content, 'utf8');
      else fs.writeFileSync(file, content, 'utf8');
      argv = command.map((item) => item.split('{tmpfile}').join(file));
    } else if (config.stdin) {
      argv = command;
      inputData = content;
    } else {
      argv = command.map((item) => item.split('{code}').join(content));
    }
  } catch (err) {
    if (tempDir) {
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
    }
    return Promise.resolve({
      stdout: '', stderr: '', error: '准备脚本失败：' + err.message, ms: 0, lang: key
    });
  }

  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = '';
    let stderr = '';
    let settled = false;
    let proc;
    try {
      proc = spawn(argv[0], argv.slice(1), { cwd: cwd, windowsHide: true });
    } catch (err) {
      if (tempDir) {
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
      }
      resolve({ stdout: '', stderr: '', error: '启动脚本失败：' + err.message, ms: 0, lang: key });
      return;
    }

    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (tempDir) {
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
      }
      resolve({
        stdout: stdout,
        stderr: stderr,
        error: error,
        ms: Date.now() - started,
        lang: key,
        label: config.label || key
      });
    };

    const timer = setTimeout(() => {
      try { proc.kill(); } catch (err) { /* ignore */ }
      finish('执行超时（' + Math.round(timeoutMs / 1000) + ' 秒）');
    }, timeoutMs);

    proc.stdout.setEncoding('utf8');
    proc.stderr.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => { stdout += chunk; });
    proc.stderr.on('data', (chunk) => { stderr += chunk; });
    proc.on('error', (err) => finish('启动脚本失败：' + err.message));
    proc.on('close', (exitCode) => {
      finish(exitCode === 0 ? '' : (stderr.trim() || ('退出码 ' + exitCode)));
    });

    if (inputData !== null && proc.stdin) {
      proc.stdin.end(inputData);
    }
  });
}

function disposeRunners() {
  workers.forEach((worker) => worker.kill());
  workers.clear();
  pythonCache = { key: null, result: null };
}

module.exports = {
  resolvePython: resolvePython,
  checkPython: checkPython,
  runPython: runPython,
  scriptsPayload: scriptsPayload,
  runScript: runScript,
  disposeRunners: disposeRunners
};
