import { buildBreadcrumbResult } from './BreadcrumbBuilder.js';
import { ClipboardWriter } from './ClipboardWriter.js';
import {
  buildAncestorFolders,
  buildItemLink,
  replaceRootLabel,
  resolvePageContext,
} from './FolderPathResolver.js';
import { readSelectedItemNames } from './SelectionReader.js';
import { SelectionTracker } from './SelectionTracker.js';
import { readBreadcrumbRootLabel } from './BreadcrumbRootLabelReader.js';
import { readSiteHeaderTitle } from './SiteHeaderTitleReader.js';
import { resolveBacklogIssueContext } from './BacklogIssueResolver.js';
import {
  readBacklogIssueSummary,
  readBacklogProjectName,
} from './BacklogIssueReader.js';
import { buildBacklogLinkResult } from './BacklogLinkBuilder.js';
import { BreadcrumbResolutionError } from '../shared/errors.js';
import { SMART_LINK_COPY_MESSAGE } from '../shared/messages.js';
import type { BacklogIssueContext, ClipboardContent } from '../shared/types';

const clipboardWriter = new ClipboardWriter();
const selectionTracker = new SelectionTracker();

const TOAST_ELEMENT_ID = 'smart-link-copy-error-toast';
const TOAST_DISPLAY_DURATION_MS = 4000;

function showErrorToast(message: string): void {
  document.getElementById(TOAST_ELEMENT_ID)?.remove();

  const toast = document.createElement('div');
  toast.id = TOAST_ELEMENT_ID;
  toast.textContent = message;
  toast.style.position = 'fixed';
  toast.style.right = '16px';
  toast.style.bottom = '16px';
  toast.style.zIndex = '2147483647';
  toast.style.padding = '8px 16px';
  toast.style.borderRadius = '4px';
  toast.style.backgroundColor = '#323130';
  toast.style.color = '#ffffff';
  toast.style.fontSize = '14px';

  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), TOAST_DISPLAY_DURATION_MS);
}

// 右クリック位置の対象(ファイル/フォルダー行)は検知しない。SharePoint/OneDriveは行の右クリックに
// 独自のコンテキストメニューを表示し、ブラウザのネイティブメニュー(拡張機能のメニュー項目を含む)を
// 抑制してしまうため、行単位の検知に依存しない設計とする。代わりに「現在表示しているページ = どの
// フォルダーを見ているか」をアドレスバーURLから読み取り、そのままパンくずとしてコピーする。
// 加えて、右クリック対象ではなく「選択されているアイテム」(選択状態は独自メニューの影響を受けない)の
// 名前を、右クリック直前のスナップショットから取得してパンくずの下に列挙する。
// URLの`id`パラメータから起点(ドキュメントライブラリ名)を特定できるが、SharePointでは複数サイトで
// 同じライブラリ名(「Shared Documents」等)が重複しやすい。そのため起点ラベルは次の優先順で決める。
// 1. SharePointの場合、ページヘッダーのサイト名(`[data-automationid="SiteHeaderTitle"]`)。
//    SharePointのパンくずUIの起点はサイト名ではなくライブラリの表示名(「ドキュメント」)のため、ヘッダーから読む。
// 2. OneDrive/SharePoint共通のパンくずUI(`[data-automationid="breadcrumb-crumb"]`)の起点側(OneDriveの「マイファイル」等)。
//    階層が深いとパンくずUIの起点側が折りたたまれて読めない。
// 3. どちらも取得できなければURLベースの起点のまま。
function buildSharePointContent(): ClipboardContent {
  const context = resolvePageContext(window.location.href);
  if (!context) {
    throw new BreadcrumbResolutionError(
      'フォルダー階層を取得できませんでした',
      'url-parse-failed'
    );
  }

  let segments = buildAncestorFolders(context);
  const siteTitle =
    context.siteType === 'sharepoint-site'
      ? readSiteHeaderTitle(document)
      : null;
  const rootLabel = siteTitle ?? readBreadcrumbRootLabel(document, segments);
  // 実機でDOM構造が想定と異なり起点ラベルを取得できない場合の切り分け用
  console.debug('[Smart Link Copy] 起点ラベル', rootLabel);
  if (rootLabel) {
    segments = replaceRootLabel(segments, rootLabel);
  }

  const selectedItems =
    selectionTracker.getSnapshot() ?? readSelectedItemNames(document);
  // 実機でDOM構造が想定と異なり選択アイテムを取得できない場合の切り分け用
  console.debug('[Smart Link Copy] 選択アイテム', selectedItems);

  return buildBreadcrumbResult(segments, selectedItems, (name) =>
    buildItemLink(context, name)
  );
}

// Backlogの課題ページでは「プロジェクト名 > 課題名」と課題URLをコピーする。
// プロジェクト名はページ上部のヘッダーから読むが、取得できない場合もコピー自体は成立させるため
// URLのプロジェクトキー(例: SPRING)で代替する。課題名は代替手段が無いため、取得できなければエラーにする。
function buildBacklogContent(context: BacklogIssueContext): ClipboardContent {
  const projectName = readBacklogProjectName(document);
  const issueSummary = readBacklogIssueSummary(document);
  // 実機でDOM構造が想定と異なり取得できない場合の切り分け用
  console.debug('[Smart Link Copy] Backlog', { projectName, issueSummary });
  if (!issueSummary) {
    throw new BreadcrumbResolutionError(
      'Backlogの課題名を取得できませんでした',
      'backlog-issue-not-found'
    );
  }

  return buildBacklogLinkResult({
    projectName: projectName ?? context.projectKey,
    issueSummary,
    issueUrl: context.issueUrl,
  });
}

export async function runSmartLinkCopy(): Promise<void> {
  try {
    const backlogContext = resolveBacklogIssueContext(window.location.href);
    const content = backlogContext
      ? buildBacklogContent(backlogContext)
      : buildSharePointContent();
    await clipboardWriter.write(content);
  } catch (error) {
    if (error instanceof BreadcrumbResolutionError) {
      showErrorToast('Smart Link Copyに失敗しました。もう一度お試しください');
      return;
    }
    throw error;
  }
}

export function initializeContentScript(): void {
  selectionTracker.attach();

  chrome.runtime.onMessage.addListener(
    (message: unknown, _sender, sendResponse) => {
      if (message === SMART_LINK_COPY_MESSAGE) {
        void runSmartLinkCopy().then(() => sendResponse());
        return true;
      }
      return undefined;
    }
  );
}

initializeContentScript();
