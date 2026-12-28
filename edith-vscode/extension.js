const vscode = require('vscode');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Session } = require('./session');
const { isSecret } = require('./safety');
const { toast } = require('./common');

// What the chat needs from VS Code.
class Panel {
  constructor(context) {
    this.context = context;
    this.ready = new Promise(resolve => { this.setReady = resolve; });
    this.lastSeen = '';
    vscode.window.onDidChangeActiveTextEditor(e => { if (e && e.document.uri.scheme === 'file') this.editor = e; }, null, context.subscriptions);
    this.editor = vscode.window.activeTextEditor;
    this.session = new Session(this);
  }

  root() {
    const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
    return folder && folder.uri.scheme === 'file' ? folder.uri.fsPath : null;
  }
  trusted() { return vscode.workspace.isTrusted; }
  post(message) { if (this.view) this.view.webview.postMessage(message); }
  forget() { this.lastSeen = ''; }
  // Only when the user is not already looking at her.
  notify(title, text) {
    if (!vscode.window.state.focused) toast(title, text);
    else if (!this.view || !this.view.visible) vscode.window.showInformationMessage(`${title}: ${text}`, 'Show').then(pick => { if (pick) this.show(); });
  }
  isDirty(file) { return vscode.workspace.textDocuments.some(d => d.isDirty && d.uri.fsPath.toLowerCase() === file.toLowerCase()); }
  openUrl(url) { return vscode.env.openExternal(vscode.Uri.parse(url)); }
  async openFile(file) { await vscode.window.showTextDocument(vscode.Uri.file(file), { viewColumn: vscode.ViewColumn.One, preview: false }); }
  // A project other than this one gets its own window, so nothing the user has open goes away.
  async openCode(folder, file, line) {
    const root = this.root();
    const at = file ? ` at ${path.basename(file)} line ${line}` : '';
    if (root && folder.toLowerCase() === root.toLowerCase()) { if (file) await vscode.window.showTextDocument(vscode.Uri.file(file), { viewColumn: vscode.ViewColumn.One, preview: false, selection: new vscode.Range(line - 1, 0, line - 1, 0) }); return `That project is already open here${at}.`; }
    const { execFile } = require('child_process');
    await new Promise(resolve => { const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; execFile(process.execPath, ['--new-window', folder, ...(file ? ['-g', `${file}:${line}`] : [])], { env, timeout: 8000 }, resolve); });
    return `Opened ${path.basename(folder)} in a new VS Code window${at}.`;
  }
  problems() {
    return vscode.languages.getDiagnostics().flatMap(([uri, list]) => list
      .filter(d => d.severity <= vscode.DiagnosticSeverity.Warning)
      .map(d => `${vscode.workspace.asRelativePath(uri)}:${d.range.start.line + 1}: ${d.message}`)).slice(0, 25).join('\n');
  }

  resolveWebviewView(view) {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [this.context.extensionUri] };
    const nonce = crypto.randomBytes(16).toString('hex');
    const uri = name => view.webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, name));
    view.webview.html = fs.readFileSync(path.join(__dirname, 'panel.html'), 'utf8')
      .replace(/{{nonce}}/g, nonce).replace('{{source}}', view.webview.cspSource).replace('{{images}}', `${view.webview.cspSource} data:`).replace('{{head}}', '').replace('{{boot}}', '')
      .replace('{{css}}', uri('panel.css')).replace('{{js}}', uri('panel.js'));
    view.webview.onDidReceiveMessage(m => { this.session.receive(m); if (m.type === 'ready') this.setReady(); });
    view.onDidDispose(() => { this.session.stop(); this.view = null; this.ready = new Promise(resolve => { this.setReady = resolve; }); });
  }

  // Tells Edith what is on screen, so she need not look it up. Sent again only when it changes.
  onScreen() {
    // Panels such as Output also count as editors, so take the first one showing a real file.
    const editor = [vscode.window.activeTextEditor, this.editor, ...vscode.window.visibleTextEditors]
      .find(e => e && !e.document.isClosed && e.document.uri.scheme === 'file');
    if (!editor || isSecret(editor.document.fileName)) return '';
    const { document, selection } = editor;
    const name = vscode.workspace.asRelativePath(document.uri);
    let part;
    if (!selection.isEmpty) part = `Selected in ${name}, line ${selection.start.line + 1}:\n${document.getText(selection).slice(0, 4000)}`;
    else {
      const first = Math.max(0, selection.active.line - 30);
      const last = Math.min(document.lineCount, first + 60);
      const lines = [];
      for (let i = first; i < last; i++) lines.push(document.lineAt(i).text);
      part = `Open file ${name}, lines ${first + 1}-${last} of ${document.lineCount}:\n${lines.join('\n').slice(0, 2500)}`;
    }
    if (part === this.lastSeen) return '';
    this.lastSeen = part;
    return `[On screen. ${part}]\n\n`;
  }

  toFront() { this.show(); }
  async show() {
    await vscode.commands.executeCommand('edith.chat.focus');
    await this.ready;
    this.post({ type: 'focus' });
  }
}

exports.activate = context => {
  const panel = new Panel(context);
  const command = (name, run) => vscode.commands.registerCommand(name, run);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('edith.chat', panel, { webviewOptions: { retainContextWhenHidden: true } }),
    command('edith.open', () => panel.show()),
    command('edith.fix', async () => { await panel.show(); panel.session.send("What's wrong with the code on my screen? Tell me your best theory first.", false); }),
    command('edith.undo', async () => { await panel.show(); panel.session.undo(); }),
    command('edith.personality', async () => { await panel.show(); panel.openFile(panel.session.store.personalityFile); }),
    command('edith.memory', async () => { await panel.show(); panel.session.openMemory(); }),
    command('edith.sleep', async () => { await panel.show(); panel.session.sleep(); }),
    command('edith.log', async () => { await panel.show(); panel.session.store.log('Log opened'); panel.openFile(panel.session.store.logFile); }),
    { dispose: () => { panel.session.stop(); panel.session.browser.close(); panel.session.screen.stop(); panel.session.live.close(); } }
  );
};
