import * as vscode from 'vscode';
import * as path from 'node:path';
import {
  FlagStore,
  evaluateFlags,
  buildSummary,
  buildCleanupReport,
  cleanupReportMarkdown,
  type Flag,
  type FlagEvaluation,
} from '@flagboard/core';

const STORE_REL = path.join('.flagboard', 'flags.json');

function storePath(): string {
  const folder = vscode.workspace.workspaceFolders?.[0];
  const root = folder ? folder.uri.fsPath : process.cwd();
  return path.join(root, STORE_REL);
}

async function loadEvaluations(): Promise<FlagEvaluation[]> {
  const store = new FlagStore({ filePath: storePath() });
  const flags = await store.list();
  return evaluateFlags(flags);
}

type NodeKind = 'root' | 'flag' | 'owner';

class FlagNode extends vscode.TreeItem {
  constructor(
    public readonly kind: NodeKind,
    label: string,
    public readonly detail?: string,
    public readonly flag?: Flag,
    public readonly evaluation?: FlagEvaluation,
  ) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.contextValue = kind;
    if (kind === 'root') {
      this.iconPath = new vscode.ThemeIcon('flag');
      this.description = detail;
    } else if (kind === 'owner') {
      this.iconPath = new vscode.ThemeIcon('person');
      this.description = detail;
      this.contextValue = 'owner';
    } else {
      const state = evaluation?.state ?? 'active';
      const icon =
        state === 'expired' ? 'error' :
        state === 'stale' ? 'warning' :
        state === 'archived' ? 'archived' :
        state === 'removed' ? 'trash' : 'circle-filled';
      this.iconPath = new vscode.ThemeIcon(icon);
      this.description = detail;
      this.tooltip = evaluation
        ? `${flag?.owner ?? ''} · ${state} · age ${evaluation.ageDays}d${evaluation.daysToExpiry !== null ? ` · expires in ${evaluation.daysToExpiry}d` : ''}`
        : label;
      this.command = { command: 'flagboard.showFlag', title: 'Show Flag', arguments: [this] };
    }
  }
}

class FlagTreeProvider implements vscode.TreeDataProvider<FlagNode> {
  private readonly _onDidChange = new vscode.EventEmitter<FlagNode | undefined | null>();
  readonly onDidChangeTreeData = this._onDidChange.event;

  refresh(): void {
    this._onDidChange.fire(undefined);
  }

  async getTreeItem(element: FlagNode): Promise<vscode.TreeItem> {
    return element;
  }

  async getChildren(element?: FlagNode): Promise<FlagNode[]> {
    const evals = await loadEvaluations();
    if (!element) {
      const summary = buildSummary(evals);
      const root = new FlagNode('root', 'FlagBoard', `${summary.total} flags · ${summary.actionable} actionable`);
      root.contextValue = 'root';
      return [root];
    }
    if (element.kind === 'root') {
      // group by owner
      const byOwner = new Map<string, FlagEvaluation[]>();
      for (const e of evals) {
        const list = byOwner.get(e.flag.owner) ?? [];
        list.push(e);
        byOwner.set(e.flag.owner, list);
      }
      const nodes: FlagNode[] = [];
      for (const [owner, list] of [...byOwner.entries()].sort((a, b) => b[1].length - a[1].length)) {
        const actionable = list.filter((e) => e.state === 'stale' || e.state === 'expired').length;
        nodes.push(new FlagNode('owner', owner, `${list.length} flags${actionable ? ` · ${actionable} actionable` : ''}`));
      }
      return nodes;
    }
    if (element.kind === 'owner') {
      const list = evals.filter((e) => e.flag.owner === element.label);
      list.sort((a, b) => b.ageDays - a.ageDays);
      return list.map((e) => {
        const dte = e.daysToExpiry;
        const detail = `${e.state} · ${e.ageDays}d${dte !== null ? ` · exp ${dte}d` : ''}`;
        return new FlagNode('flag', e.flag.name, detail, e.flag, e);
      });
    }
    return [];
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const provider = new FlagTreeProvider();
  const tree = vscode.window.createTreeView('flagboard.flags', { treeDataProvider: provider });
  context.subscriptions.push(tree);

  const refresh = vscode.commands.registerCommand('flagboard.refresh', () => provider.refresh());
  const showFlag = vscode.commands.registerCommand('flagboard.showFlag', async (node?: FlagNode) => {
    const evals = await loadEvaluations();
    const flag = node?.flag ?? evals[0]?.flag;
    if (!flag) {
      vscode.window.showInformationMessage('FlagBoard: no flags loaded. Import a flags file or run `flagboard import`.');
      return;
    }
    const e = evals.find((x) => x.flag.name === flag.name);
    const lines = [
      `Name: ${flag.name}`,
      `Owner: ${flag.owner}`,
      `Status: ${flag.status}`,
      `Created: ${flag.createdAt}`,
      flag.expiresAt ? `Expires: ${flag.expiresAt}` : 'Expires: (none)',
      e ? `Age: ${e.ageDays} days` : '',
      e && e.daysToExpiry !== null ? `Days to expiry: ${e.daysToExpiry}` : '',
      e ? `State: ${e.state}` : '',
      flag.reason ? `Reason: ${flag.reason}` : '',
    ].filter(Boolean);
    const doc = new vscode.MarkdownString(lines.join('\n\n'));
    doc.isTrusted = true;
    await vscode.window.showInformationMessage(`FlagBoard: ${flag.name} (${e?.state ?? 'unknown'})`, { modal: false });
    vscode.window.createWebviewPanel('flagboard.flag', `FlagBoard: ${flag.name}`, vscode.ViewColumn.Beside, { enableScripts: false }).webview.html = `<!doctype html><html><body style="font-family:system-ui;padding:1rem"><pre>${lines.join('\n').replace(/</g, '&lt;')}</pre></body></html>`;
  });

  const stale = vscode.commands.registerCommand('flagboard.showStale', async () => {
    const evals = await loadEvaluations();
    const stale = evals.filter((e) => e.state === 'stale' || e.state === 'expired');
    const items = stale.map((e) => ({ label: e.flag.name, description: `${e.state} · ${e.ageDays}d`, detail: e.flag.owner }));
    const picked = await vscode.window.showQuickPick(items, {
      title: `FlagBoard: ${stale.length} stale/expired flag(s)`,
      placeHolder: stale.length ? 'Pick a flag to inspect' : 'No stale or expired flags',
    });
    if (picked) {
      const e = stale.find((x) => x.flag.name === picked.label);
      if (e) await vscode.commands.executeCommand('flagboard.showFlag', new FlagNode('flag', e.flag.name, undefined, e.flag, e));
    }
  });

  const exportReport = vscode.commands.registerCommand('flagboard.exportReport', async () => {
    const store = new FlagStore({ filePath: storePath() });
    const flags = await store.list();
    const report = buildCleanupReport(flags);
    const md = cleanupReportMarkdown(report, storePath());
    const uri = await vscode.window.showSaveDialog({
      title: 'Export FlagBoard cleanup report',
      defaultUri: vscode.Uri.joinPath(vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file(process.cwd()), 'flagboard-cleanup.md'),
      filters: { 'Markdown': ['md'] },
    });
    if (!uri) return;
    await vscode.workspace.fs.writeFile(uri, Buffer.from(md, 'utf8'));
    vscode.window.showInformationMessage(`FlagBoard: cleanup report written to ${uri.fsPath}`);
  });

  const archive = vscode.commands.registerCommand('flagboard.archiveFlag', async () => {
    const evals = await loadEvaluations();
    const active = evals.filter((e) => e.state !== 'archived' && e.state !== 'removed');
    if (!active.length) {
      vscode.window.showInformationMessage('FlagBoard: no active flags to archive');
      return;
    }
    const picked = await vscode.window.showQuickPick(
      active.map((e) => ({ label: e.flag.name, description: `${e.state} · ${e.flag.owner}` })),
      { title: 'Archive flag' },
    );
    if (!picked) return;
    const reason = await vscode.window.showInputBox({ title: `Reason for archiving ${picked.label}`, prompt: 'Why is this flag being removed?' });
    if (reason === undefined) return;
    const store = new FlagStore({ filePath: storePath() });
    await store.markForRemoval(picked.label, reason || 'marked for removal');
    provider.refresh();
    vscode.window.showInformationMessage(`FlagBoard: archived ${picked.label}`);
  });

  context.subscriptions.push(refresh, showFlag, stale, exportReport, archive);
}

export function deactivate(): void {}
