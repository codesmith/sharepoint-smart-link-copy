// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { readSiteHeaderTitle } from '../../../src/content/SiteHeaderTitleReader';

function createRoot(html: string): HTMLElement {
  const doc = document.implementation.createHTMLDocument('test');
  doc.body.innerHTML = html;
  return doc.body;
}

// 実機のSharePointチームサイトのページヘッダーから取得したDOM構造に基づく
const SITE_HEADER_HTML = `
  <div class="titleSubcell-112">
    <div class="___4djr5r0 f1bxpd7w" data-is-visible="true">
      <div class="ms-TooltipHost ms-TooltipHostShim ___e3zd400 f1w7gpdv">
        <span data-automationid="SiteHeaderTitle" role="heading" aria-level="2" aria-describedby="tooltip-4" style="display: inline-block;">
          <div class="deferredLivePersonaCardRoot deferredLivePersonaCardRoot_a67eeec2 hoverTargetFocusRing_a67eeec2" data-is-focusable="false">
            <span class="titleFontFromHeaderTypography-140 lpcCommonWeb-hoverTarget lpc-hover-target-container" tabindex="0" id="SiteHeaderTitle" data-lpc-hover-target-id="lpc-react-target-0" role="button" aria-haspopup="dialog" aria-label="カードを開く" data-is-focusable="true">MS365検証</span>
          </div>
        </span>
      </div>
      <span hidden=""></span>
    </div>
  </div>
`;

describe('readSiteHeaderTitle', () => {
  it('実際のSharePointのページヘッダーDOM構造から、サイト名を取得する', () => {
    // Given: 準備
    const root = createRoot(SITE_HEADER_HTML);

    // When: 実行
    const title = readSiteHeaderTitle(root);

    // Then: 検証
    expect(title).toBe('MS365検証');
  });

  it('前後の空白・改行を除去し、連続する空白を1つにまとめる', () => {
    // Given: 準備
    const root = createRoot(
      '<span data-automationid="SiteHeaderTitle">\n  営業部   サイト \n</span>'
    );

    // When: 実行
    const title = readSiteHeaderTitle(root);

    // Then: 検証
    expect(title).toBe('営業部 サイト');
  });

  it('ヘッダー要素が無い場合はnullを返す', () => {
    // Given: 準備
    const root = createRoot('<div>ヘッダーなし</div>');

    // When: 実行
    const title = readSiteHeaderTitle(root);

    // Then: 検証
    expect(title).toBeNull();
  });

  it('ヘッダー要素のテキストが空の場合はnullを返す', () => {
    // Given: 準備
    const root = createRoot(
      '<span data-automationid="SiteHeaderTitle">  </span>'
    );

    // When: 実行
    const title = readSiteHeaderTitle(root);

    // Then: 検証
    expect(title).toBeNull();
  });
});
