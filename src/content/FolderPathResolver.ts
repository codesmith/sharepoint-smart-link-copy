import type { BreadcrumbSegment, PageContext, SiteType } from '../shared/types';

const ONEDRIVE_PERSONAL_HOST = 'onedrive.live.com';
const SHAREPOINT_HOST_SUFFIX = '.sharepoint.com';

function detectSiteType(hostname: string): SiteType | null {
  if (hostname === ONEDRIVE_PERSONAL_HOST) {
    return 'onedrive-personal';
  }
  if (hostname.endsWith(SHAREPOINT_HOST_SUFFIX)) {
    return 'sharepoint-site';
  }
  return null;
}

// SharePointのドキュメントライブラリのビューページは `/sites/<サイト名>/<ライブラリ名>/Forms/AllItems.aspx` という
// pathnameを持つ。`Forms`セグメントの位置を返す(先頭にある、または見つからない場合は-1)。
function findFormsIndex(pathSegments: string[]): number {
  const index = pathSegments.findIndex(
    (segment) => segment.toLowerCase() === 'forms'
  );
  return index > 0 ? index : -1;
}

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

// ライブラリのトップ階層を表示しているURLには`id`パラメータが無い。SharePointの場合は、pathnameの`Forms`の
// 手前まで(`/sites/<サイト名>/<ライブラリ名>`)を現在地のパスとみなす。それ以外はnull。
function resolveIdParamFromPathname(
  siteType: SiteType,
  pathname: string
): string | null {
  if (siteType !== 'sharepoint-site') {
    return null;
  }
  const pathSegments = pathname.split('/').filter(Boolean);
  const formsIndex = findFormsIndex(pathSegments);
  if (formsIndex < 0) {
    return null;
  }
  return (
    '/' + pathSegments.slice(0, formsIndex).map(decodePathSegment).join('/')
  );
}

export function resolvePageContext(url: string): PageContext | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  const siteType = detectSiteType(parsed.hostname);
  if (!siteType) {
    return null;
  }

  const idParam = parsed.searchParams.get('id');
  const folderPath = idParam
    ? decodeURIComponent(idParam)
    : resolveIdParamFromPathname(siteType, parsed.pathname);
  if (!folderPath) {
    return null;
  }

  return {
    siteType,
    origin: parsed.origin,
    pathname: parsed.pathname,
    idParam: folderPath,
    viewId: parsed.searchParams.get('viewid') ?? undefined,
  };
}

/**
 * SharePointチームサイトのURLは通常 `/sites/<サイト名>/<ライブラリ名>/Forms/AllItems.aspx` という
 * pathnameを持つ。idパラメータのパスも同じ `sites/<サイト名>` プレフィックスを共有するため、
 * pathname上でライブラリ名(Formsの直前のセグメント)を特定し、そこまでのセグメント数を
 * idパラメータ側でも「サイトパス」としてスキップする。
 * Formsセグメントが見つからない等、想定外のURL構造の場合は、idパラメータの先頭セグメントを
 * そのままライブラリ名(起点)とみなすフォールバックとする。
 */
function resolveSharePointRootIndex(
  context: PageContext,
  idSegments: string[]
): number {
  const pathSegments = context.pathname.split('/').filter(Boolean);
  const formsIndex = findFormsIndex(pathSegments);

  if (formsIndex > 0) {
    const sitePathSegments = pathSegments.slice(0, formsIndex - 1);
    const idHasSamePrefix = sitePathSegments.every(
      (segment, index) => idSegments[index] === segment
    );
    if (idHasSamePrefix) {
      return sitePathSegments.length;
    }
  }

  return 0;
}

function buildLinkForPath(
  context: PageContext,
  absolutePathSegments: string[]
): string {
  const link = new URL(context.origin + context.pathname);
  // URLSearchParams.set() は値を渡す際に自身でパーセントエンコードを行うため、
  // ここで encodeURIComponent() を重ねて呼ぶと二重エンコード(例: %2F → %252F)になってしまう。
  // そのため、デコード済みの生のパス文字列をそのまま渡す。
  link.searchParams.set('id', '/' + absolutePathSegments.join('/'));
  if (context.viewId) {
    link.searchParams.set('viewid', context.viewId);
  }
  return link.toString();
}

// 起点セグメントのリンク。SharePointのライブラリのビューページなら、`id`を付けないライブラリのトップ
// (トップ階層を表示しているときのURLと同じ形。`viewid`のみ引き継ぎ、`FolderCTID`等は付けない)にする。
// OneDrive(個人)や想定外のURL構造ではリンクを付けない(null)。
function buildRootLink(context: PageContext): string | null {
  if (context.siteType !== 'sharepoint-site') {
    return null;
  }
  const pathSegments = context.pathname.split('/').filter(Boolean);
  if (findFormsIndex(pathSegments) < 0) {
    return null;
  }
  const link = new URL(context.origin + context.pathname);
  if (context.viewId) {
    link.searchParams.set('viewid', context.viewId);
  }
  return link.toString();
}

export function buildAncestorFolders(
  context: PageContext
): BreadcrumbSegment[] {
  const segments = context.idParam.split('/').filter(Boolean);

  // OneDrive個人領域: personal/<userId>/Documents はパンくずに表示せず「マイファイル」を起点にする
  // SharePointチームサイト: サイトパス(sites/<サイト名>等)をスキップし、ライブラリ名を起点にする
  const rootIndex =
    context.siteType === 'onedrive-personal'
      ? 2
      : resolveSharePointRootIndex(context, segments);
  const rootLabel =
    context.siteType === 'onedrive-personal'
      ? 'マイファイル'
      : segments[rootIndex];
  const folderSegments = segments.slice(rootIndex + 1);
  const basePathSegments = segments.slice(0, rootIndex + 1);

  const result: BreadcrumbSegment[] = [
    { label: rootLabel, url: buildRootLink(context) },
  ];

  folderSegments.forEach((name, index) => {
    const partialPath = [
      ...basePathSegments,
      ...folderSegments.slice(0, index + 1),
    ];
    result.push({ label: name, url: buildLinkForPath(context, partialPath) });
  });

  return result;
}

// SharePointでは起点ラベル(ドキュメントライブラリ名)が複数サイトで重複しやすく、どのサイトの資料か
// 分かりにくいため、呼び出し側(index.ts)がDOMから読み取ったサイト名で起点ラベルのみを置き換える。
// 起点のurl(SharePointならライブラリのトップへのリンク)はそのまま維持する。
export function replaceRootLabel(
  segments: BreadcrumbSegment[],
  label: string
): BreadcrumbSegment[] {
  if (segments.length === 0) {
    return segments;
  }

  return [{ ...segments[0], label }, ...segments.slice(1)];
}

// SharePointでは、現在のフォルダーのサーバー相対パス(`id`パラメータ)にアイテム名を連結した直接パスで
// ファイルを開ける(実機で確認済み)。ただし直接パスのままだとOfficeファイルはダウンロードになるため、
// ブラウザ(Office Online)で開く`?web=1`を付ける。
// なお`Forms/AllItems.aspx?id=<ファイルパス>`の形式はファイルを空のフォルダーとして表示してしまうため使えない。
// OneDrive(個人。onedrive.live.com)は直接パス形式で開けないため、リンクを付けない(null)。
export function buildItemLink(
  context: PageContext,
  itemName: string
): string | null {
  if (context.siteType === 'onedrive-personal') {
    return null;
  }

  const pathSegments = [
    ...context.idParam.split('/').filter(Boolean),
    itemName,
  ];
  const encodedPath = pathSegments
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${context.origin}/${encodedPath}?web=1`;
}
