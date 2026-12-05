// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import {
  buildAncestorFolders,
  buildItemLink,
  replaceRootLabel,
  resolvePageContext,
} from '../../../src/content/FolderPathResolver';
import { readSiteHeaderTitle } from '../../../src/content/SiteHeaderTitleReader';
import { readBreadcrumbRootLabel } from '../../../src/content/BreadcrumbRootLabelReader';
import { buildBreadcrumbResult } from '../../../src/content/BreadcrumbBuilder';

function createDom(html: string): Document {
  const doc = document.implementation.createHTMLDocument('test');
  doc.body.innerHTML = html;
  return doc;
}

// content/index.tsのbuildSharePointContentと同じ優先順で起点ラベルを決めてパンくずを構築する
function buildBreadcrumbText(
  url: string,
  dom: Document,
  selectedItems: string[] = []
): string {
  const context = resolvePageContext(url)!;
  let segments = buildAncestorFolders(context);
  const siteTitle =
    context.siteType === 'sharepoint-site' ? readSiteHeaderTitle(dom) : null;
  const rootLabel = siteTitle ?? readBreadcrumbRootLabel(dom, segments);
  if (rootLabel) {
    segments = replaceRootLabel(segments, rootLabel);
  }
  return buildBreadcrumbResult(segments, selectedItems).text;
}

// 実機のSharePointチームサイト(「MS365検証」)のページヘッダーDOM構造に基づく
const SITE_HEADER_HTML = `
  <div class="titleSubcell-112">
    <span data-automationid="SiteHeaderTitle" role="heading" aria-level="2" aria-describedby="tooltip-4">
      <div class="deferredLivePersonaCardRoot">
        <span id="SiteHeaderTitle" role="button" aria-label="カードを開く">MS365検証</span>
      </div>
    </span>
  </div>
`;

// 階層が深く、起点側(ドキュメント > あいうえお)が📁メニューに折りたたまれたパンくずUI
const COLLAPSED_BREADCRUMB_HTML = `
  <ol data-automationid="breadcrumb-root-id">
    <li><button aria-label="その他の項目"><i data-icon-name="FabricFolder"></i></button></li>
    <li><h1><button data-automationid="breadcrumb-crumb"><span title="検証">検証</span></button></h1></li>
  </ol>
`;

const SHAREPOINT_URL =
  'https://contoso.sharepoint.com/sites/MS365/Shared%20Documents/Forms/AllItems.aspx?id=' +
  encodeURIComponent('/sites/MS365/Shared Documents/あいうえお/検証');

describe('Smart Link Copy(SharePointのページヘッダーからのサイト名取得)', () => {
  it('パンくずUIが折りたたまれていても、起点がページヘッダーのサイト名になる', () => {
    // Given: 準備
    const dom = createDom(SITE_HEADER_HTML + COLLAPSED_BREADCRUMB_HTML);

    // When: 実行
    const text = buildBreadcrumbText(SHAREPOINT_URL, dom, ['Book.xlsx']);

    // Then: 検証
    expect(text).toBe('MS365検証 > あいうえお > 検証\n　┗ Book.xlsx');
  });

  it('パンくずUIの起点がライブラリ表示名(「ドキュメント」)でも、サイト名が優先される', () => {
    // Given: 準備
    const dom = createDom(
      SITE_HEADER_HTML +
        '<button data-automationid="breadcrumb-crumb"><span title="ドキュメント">ドキュメント</span></button>' +
        '<button data-automationid="breadcrumb-crumb"><span title="あいうえお">あいうえお</span></button>' +
        '<button data-automationid="breadcrumb-crumb"><span title="検証">検証</span></button>'
    );

    // When: 実行
    const text = buildBreadcrumbText(SHAREPOINT_URL, dom);

    // Then: 検証
    expect(text).toBe('MS365検証 > あいうえお > 検証');
  });

  it('ページヘッダーが無い場合は、従来通りURLベースの起点(ライブラリ名)にフォールバックする', () => {
    // Given: 準備
    const dom = createDom(COLLAPSED_BREADCRUMB_HTML);

    // When: 実行
    const text = buildBreadcrumbText(SHAREPOINT_URL, dom);

    // Then: 検証
    expect(text).toBe('Shared Documents > あいうえお > 検証');
  });

  it('OneDrive(個人)ではページヘッダーを読まず、従来通りパンくずUIの「マイファイル」を使う', () => {
    // Given: 準備
    const url =
      'https://onedrive.live.com/my?id=' +
      encodeURIComponent('/personal/00d5c5517f1d115b/Documents/◆自己紹介');
    const dom = createDom(
      SITE_HEADER_HTML +
        '<button data-automationid="breadcrumb-crumb"><span title="マイファイル">マイファイル</span></button>' +
        '<button data-automationid="breadcrumb-crumb"><span title="◆自己紹介">◆自己紹介</span></button>'
    );

    // When: 実行
    const text = buildBreadcrumbText(url, dom);

    // Then: 検証
    expect(text).toBe('マイファイル > ◆自己紹介');
  });

  it('ライブラリのトップ階層(idなし)でも失敗せず、サイト名(ライブラリのトップへのリンク)と選択アイテムのリンクになる', () => {
    // Given: 準備(実機の「無し(個人利用)」サイトのトップ階層URL。Generalフォルダーを選択している状態)
    const url =
      'https://benriya7.sharepoint.com/sites/msteams_fc25dc/Shared%20Documents/Forms/AllItems.aspx?viewid=8a384ccc%2D7c6b%2D4304%2Dae79%2Db00499790b2e&FolderCTID=0x01200094E92A4FBC59744983152974C4C7C448';
    const dom = createDom(
      '<span data-automationid="SiteHeaderTitle"><span id="SiteHeaderTitle">無し(個人利用)</span></span>'
    );

    // When: 実行
    const context = resolvePageContext(url)!;
    let segments = buildAncestorFolders(context);
    const siteTitle = readSiteHeaderTitle(dom);
    if (siteTitle) {
      segments = replaceRootLabel(segments, siteTitle);
    }
    const result = buildBreadcrumbResult(segments, ['General'], (name) =>
      buildItemLink(context, name)
    );

    // Then: 検証
    expect(result.text).toBe('無し(個人利用)\n　┗ General');
    expect(result.html).toBe(
      '<a href="https://benriya7.sharepoint.com/sites/msteams_fc25dc/Shared%20Documents/Forms/AllItems.aspx?viewid=8a384ccc-7c6b-4304-ae79-b00499790b2e">無し(個人利用)</a>' +
        '<br>　┗ <a href="https://benriya7.sharepoint.com/sites/msteams_fc25dc/Shared%20Documents/General?web=1">General</a>'
    );
  });
});
