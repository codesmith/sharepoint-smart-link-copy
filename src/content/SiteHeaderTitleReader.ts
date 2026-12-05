// SharePointチームサイトのページヘッダーに表示されているサイト名(例:「MS365検証」)を読み取る。
// SharePointのパンくずUIの起点はサイト名ではなくドキュメントライブラリの表示名(「ドキュメント」等)であり、
// URLの`id`パラメータにもサイト名は含まれないため、ヘッダーから読む必要がある。
// 実機のDOMでは`<span data-automationid="SiteHeaderTitle">`の内側にサイト名のテキストがある。
// ハッシュ付きクラス名ではなく、安定した自動化属性で特定する。見つからない場合は例外を投げずnullを返す。
const SITE_HEADER_TITLE_SELECTOR = '[data-automationid="SiteHeaderTitle"]';

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').replace(/[\t\n\r ]+/g, ' ').replace(/^ | $/g, '');
}

export function readSiteHeaderTitle(root: ParentNode): string | null {
  const title = normalizeText(
    root.querySelector(SITE_HEADER_TITLE_SELECTOR)?.textContent
  );
  return title || null;
}
