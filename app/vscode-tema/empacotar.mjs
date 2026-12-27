// Monta o tema "Agenda" do VS Code e o empacota em agenda-tema.vsix, sem depender
// de loja nem de programa de terceiros.
//   node empacotar.mjs
//   code --install-extension agenda-tema.vsix --force
import { writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';

const VERSAO = '1.0.0';
export const C = {
  fundo: '#0c0d11', quadro: '#101116', campo: '#16161b', linha: '#17130f', selecao: '#3d2510',
  tinta: '#f1e6d8', tinta2: '#b8a592', apagado: '#a5937f', eixo: '#7a5433', grade: '#3a2b1f',
  ambar: '#ff9d45', ciano: '#5fdcea', verde: '#5fd6a5', vermelho: '#ff7a6b', azul: '#6cbcf5', rosa: '#f07ab0', amarelo: '#e0b04a', lilas: '#bda2f5', preto: '#17100a',
};

const cores = {
  foreground: C.tinta, descriptionForeground: C.tinta2, disabledForeground: C.apagado, errorForeground: C.vermelho, focusBorder: C.ciano, 'icon.foreground': C.tinta2,
  'selection.background': C.selecao, 'widget.shadow': '#00000080', 'widget.border': C.eixo, 'sash.hoverBorder': C.ambar,
  'textLink.foreground': C.ciano, 'textLink.activeForeground': C.ciano, 'textBlockQuote.background': C.quadro, 'textBlockQuote.border': C.ciano, 'textCodeBlock.background': '#241b13', 'textPreformat.foreground': C.tinta, 'textPreformat.background': '#241b13', 'textSeparator.foreground': C.eixo,
  'titleBar.activeBackground': '#1a1009', 'titleBar.activeForeground': C.ambar, 'titleBar.inactiveBackground': C.fundo, 'titleBar.inactiveForeground': C.tinta2, 'titleBar.border': C.ambar,
  'commandCenter.background': C.campo, 'commandCenter.foreground': C.tinta2, 'commandCenter.border': C.eixo, 'commandCenter.activeBackground': C.linha, 'commandCenter.activeForeground': C.ambar, 'commandCenter.activeBorder': C.ciano,
  'activityBar.background': C.fundo, 'activityBar.foreground': C.ambar, 'activityBar.inactiveForeground': C.apagado, 'activityBar.border': C.grade, 'activityBar.activeBorder': C.ambar, 'activityBarBadge.background': C.ambar, 'activityBarBadge.foreground': C.preto, 'activityBarTop.foreground': C.ambar, 'activityBarTop.inactiveForeground': C.apagado, 'activityBarTop.activeBorder': C.ambar,
  'sideBar.background': C.fundo, 'sideBar.foreground': C.tinta, 'sideBar.border': C.grade, 'sideBarTitle.foreground': C.ambar, 'sideBarSectionHeader.background': C.quadro, 'sideBarSectionHeader.foreground': C.ambar, 'sideBarSectionHeader.border': C.grade,
  'list.activeSelectionBackground': '#33200f', 'list.activeSelectionForeground': C.ambar, 'list.activeSelectionIconForeground': C.ambar, 'list.inactiveSelectionBackground': '#1f1812', 'list.inactiveSelectionForeground': C.tinta, 'list.hoverBackground': C.linha, 'list.focusOutline': C.ciano, 'list.highlightForeground': C.ciano, 'list.errorForeground': C.vermelho, 'list.warningForeground': C.amarelo, 'tree.indentGuidesStroke': C.eixo,
  'editorGroup.border': C.eixo, 'editorGroupHeader.tabsBackground': C.fundo, 'editorGroupHeader.tabsBorder': C.grade, 'editorGroupHeader.noTabsBackground': C.fundo, 'editorGroup.dropBackground': '#ff9d4522',
  'tab.activeBackground': C.quadro, 'tab.activeForeground': C.ambar, 'tab.activeBorderTop': C.ambar, 'tab.inactiveBackground': C.fundo, 'tab.inactiveForeground': C.tinta2, 'tab.border': C.grade, 'tab.hoverBackground': C.linha, 'tab.unfocusedActiveForeground': C.tinta, 'tab.unfocusedActiveBorderTop': C.eixo,
  'breadcrumb.background': C.fundo, 'breadcrumb.foreground': C.apagado, 'breadcrumb.focusForeground': C.ciano, 'breadcrumb.activeSelectionForeground': C.ambar, 'breadcrumbPicker.background': C.quadro,
  'editor.background': C.fundo, 'editor.foreground': C.tinta, 'editorLineNumber.foreground': '#7d6a58', 'editorLineNumber.activeForeground': C.ambar, 'editorCursor.foreground': C.ambar, 'editorCursor.background': C.preto,
  'editor.selectionBackground': C.selecao, 'editor.inactiveSelectionBackground': '#2e1d0e', 'editor.selectionHighlightBackground': '#5fdcea26', 'editor.wordHighlightBackground': '#5fdcea22', 'editor.wordHighlightStrongBackground': '#5fdcea33', 'editor.findMatchBackground': '#7a4d1c', 'editor.findMatchBorder': C.ambar, 'editor.findMatchHighlightBackground': '#ff9d4533', 'editor.lineHighlightBackground': C.linha, 'editor.lineHighlightBorder': '#00000000', 'editor.rangeHighlightBackground': '#ff9d451a',
  'editorWhitespace.foreground': '#4a3b2d', 'editorIndentGuide.background1': '#2b2119', 'editorIndentGuide.activeBackground1': C.eixo, 'editorRuler.foreground': C.grade, 'editorCodeLens.foreground': C.apagado, 'editorBracketMatch.background': '#5fdcea22', 'editorBracketMatch.border': C.ciano,
  'editorBracketHighlight.foreground1': C.ambar, 'editorBracketHighlight.foreground2': C.ciano, 'editorBracketHighlight.foreground3': C.lilas, 'editorBracketHighlight.unexpectedBracket.foreground': C.vermelho,
  'editorWidget.background': C.quadro, 'editorWidget.border': C.eixo, 'editorHoverWidget.background': C.quadro, 'editorHoverWidget.border': C.eixo, 'editorSuggestWidget.background': C.quadro, 'editorSuggestWidget.border': C.eixo, 'editorSuggestWidget.selectedBackground': '#33200f', 'editorSuggestWidget.highlightForeground': C.ciano, 'editorSuggestWidget.focusHighlightForeground': C.ciano,
  'editorError.foreground': C.vermelho, 'editorWarning.foreground': C.amarelo, 'editorInfo.foreground': C.azul, 'editorHint.foreground': C.verde, 'editorGhostText.foreground': C.apagado, 'editorInlayHint.foreground': C.tinta2, 'editorInlayHint.background': C.campo, 'editorGutter.modifiedBackground': C.azul, 'editorGutter.addedBackground': C.verde, 'editorGutter.deletedBackground': C.vermelho, 'editorOverviewRuler.border': C.fundo, 'minimap.background': C.fundo, 'editorStickyScroll.background': C.quadro, 'editorStickyScrollHover.background': C.linha,
  'diffEditor.insertedTextBackground': '#5fd6a526', 'diffEditor.removedTextBackground': '#ff7a6b26', 'diffEditor.insertedLineBackground': '#5fd6a514', 'diffEditor.removedLineBackground': '#ff7a6b14',
  'scrollbar.shadow': '#00000000', 'scrollbarSlider.background': '#5a402980', 'scrollbarSlider.hoverBackground': '#7a5433b0', 'scrollbarSlider.activeBackground': '#ff9d4590',
  'panel.background': C.fundo, 'panel.border': C.eixo, 'panelTitle.activeForeground': C.ambar, 'panelTitle.activeBorder': C.ambar, 'panelTitle.inactiveForeground': C.tinta2,
  'statusBar.background': '#1a1009', 'statusBar.foreground': C.tinta2, 'statusBar.border': C.eixo, 'statusBar.noFolderBackground': '#1a1009', 'statusBar.debuggingBackground': '#5c3a1c', 'statusBar.debuggingForeground': C.tinta, 'statusBarItem.hoverBackground': '#33200f', 'statusBarItem.remoteBackground': C.ambar, 'statusBarItem.remoteForeground': C.preto, 'statusBarItem.errorBackground': '#5c231d', 'statusBarItem.errorForeground': C.tinta, 'statusBarItem.warningBackground': '#4d3a12', 'statusBarItem.warningForeground': C.tinta,
  'input.background': C.campo, 'input.foreground': C.tinta, 'input.border': C.eixo, 'input.placeholderForeground': C.apagado, 'inputOption.activeBackground': '#5c3a1c', 'inputOption.activeBorder': C.ambar, 'inputOption.activeForeground': C.tinta, 'dropdown.background': C.campo, 'dropdown.foreground': C.tinta, 'dropdown.border': C.eixo,
  'button.background': C.ambar, 'button.foreground': C.preto, 'button.hoverBackground': C.ciano, 'button.secondaryBackground': '#2b1c0f', 'button.secondaryForeground': C.tinta, 'button.secondaryHoverBackground': '#3d2815', 'checkbox.background': C.campo, 'checkbox.border': C.eixo, 'badge.background': C.ambar, 'badge.foreground': C.preto, 'progressBar.background': C.ambar,
  'quickInput.background': C.quadro, 'quickInput.foreground': C.tinta, 'quickInputTitle.background': C.linha, 'quickInputList.focusBackground': '#33200f', 'quickInputList.focusForeground': C.ambar, 'pickerGroup.foreground': C.ciano, 'pickerGroup.border': C.grade,
  'menu.background': C.quadro, 'menu.foreground': C.tinta, 'menu.selectionBackground': '#33200f', 'menu.selectionForeground': C.ambar, 'menu.separatorBackground': C.eixo, 'menu.border': C.eixo, 'menubar.selectionBackground': '#33200f', 'menubar.selectionForeground': C.ambar,
  'notifications.background': C.quadro, 'notifications.foreground': C.tinta, 'notifications.border': C.grade, 'notificationCenterHeader.background': C.linha, 'notificationCenterHeader.foreground': C.ambar, 'notificationLink.foreground': C.ciano, 'notificationToast.border': C.eixo,
  'peekView.border': C.ambar, 'peekViewEditor.background': C.quadro, 'peekViewResult.background': C.fundo, 'peekViewTitle.background': C.linha, 'peekViewTitleLabel.foreground': C.ambar,
  'gitDecoration.modifiedResourceForeground': C.amarelo, 'gitDecoration.untrackedResourceForeground': C.verde, 'gitDecoration.addedResourceForeground': C.verde, 'gitDecoration.deletedResourceForeground': C.vermelho, 'gitDecoration.ignoredResourceForeground': C.apagado, 'gitDecoration.conflictingResourceForeground': C.rosa,
  'welcomePage.tileBackground': C.quadro, 'settings.headerForeground': C.ambar, 'settings.modifiedItemIndicator': C.ciano, 'notebook.cellBorderColor': C.grade, 'notebook.focusedCellBorder': C.ambar, 'notebook.selectedCellBackground': C.quadro,
  'terminal.background': C.fundo, 'terminal.foreground': C.tinta, 'terminalCursor.foreground': C.ambar, 'terminal.selectionBackground': C.eixo,
  'terminal.ansiBlack': '#1b1c22', 'terminal.ansiRed': C.vermelho, 'terminal.ansiGreen': C.verde, 'terminal.ansiYellow': C.amarelo, 'terminal.ansiBlue': C.azul, 'terminal.ansiMagenta': C.rosa, 'terminal.ansiCyan': C.ciano, 'terminal.ansiWhite': '#d8c8b4',
  'terminal.ansiBrightBlack': C.apagado, 'terminal.ansiBrightRed': '#ff9d90', 'terminal.ansiBrightGreen': '#8ae6c0', 'terminal.ansiBrightYellow': '#ffc46b', 'terminal.ansiBrightBlue': '#9bd2fa', 'terminal.ansiBrightMagenta': '#f7a3ca', 'terminal.ansiBrightCyan': '#96ebf4', 'terminal.ansiBrightWhite': '#fff6ea',
};

const t = (scope, foreground, fontStyle) => ({ scope, settings: { ...(foreground && { foreground }), ...(fontStyle !== undefined && { fontStyle }) } });
const codigo = [
  t(['comment', 'punctuation.definition.comment'], C.apagado, 'italic'),
  t(['string', 'constant.other.symbol', 'punctuation.definition.string'], C.verde),
  t(['constant.numeric', 'constant.language', 'constant.character', 'constant.other', 'support.constant'], C.rosa),
  t(['keyword', 'storage', 'storage.type', 'storage.modifier', 'keyword.operator.word'], C.ambar),
  t(['keyword.operator', 'punctuation'], C.tinta2),
  t(['entity.name.function', 'support.function', 'variable.function', 'meta.function-call entity.name.function'], C.ciano),
  t(['entity.name.type', 'entity.name.class', 'support.type', 'support.class', 'entity.other.inherited-class'], C.lilas),
  t(['variable', 'variable.other', 'meta.definition.variable'], C.tinta),
  t(['variable.parameter'], '#ffd0a0', 'italic'),
  t(['variable.language', 'entity.name.tag', 'support.function.be.latex', 'keyword.control.latex', 'storage.type.function.latex'], C.ambar),
  t(['entity.other.attribute-name', 'support.type.property-name', 'variable.parameter.function.latex'], C.azul),
  t(['constant.other.reference.latex', 'constant.other.reference.citation.latex'], C.ciano),
  t(['invalid'], C.vermelho),
  // Markdown: o texto corrido manda; as marcas ficam apagadas.
  t(['markup.heading', 'entity.name.section', 'punctuation.definition.heading'], C.ambar, 'bold'),
  t(['markup.bold'], '#fff6ea', 'bold'),
  t(['markup.italic'], '#ffd0a0', 'italic'),
  t(['markup.quote'], '#d8c8b4', 'italic'),
  t(['markup.inline.raw', 'markup.fenced_code', 'markup.raw'], C.verde),
  t(['markup.underline.link', 'string.other.link', 'constant.other.reference.link'], C.ciano),
  t(['punctuation.definition.list.begin.markdown', 'punctuation.definition.quote.begin.markdown', 'meta.separator.markdown'], C.ambar),
  t(['punctuation.definition.bold.markdown', 'punctuation.definition.italic.markdown', 'punctuation.definition.raw.markdown'], C.apagado),
  t(['markup.inserted'], C.verde), t(['markup.deleted'], C.vermelho), t(['markup.changed'], C.amarelo),
];
export const tema = { $schema: 'vscode://schemas/color-theme', name: 'Agenda', type: 'dark', semanticHighlighting: true, colors: cores, tokenColors: codigo };

const manifesto = {
  name: 'agenda-tema', displayName: 'Agenda', description: 'Cores da agenda: âmbar e ciano sobre fundo escuro.', version: VERSAO, publisher: 'agenda-local', private: true,
  engines: { vscode: '^1.80.0' }, categories: ['Themes'], contributes: { themes: [{ label: 'Agenda', uiTheme: 'vs-dark', path: './themes/agenda-color-theme.json' }] },
};
const vsix = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
<Metadata><Identity Language="en-US" Id="${manifesto.name}" Version="${VERSAO}" Publisher="${manifesto.publisher}"/><DisplayName>${manifesto.displayName}</DisplayName><Description xml:space="preserve">${manifesto.description}</Description><Categories>Themes</Categories><Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="${manifesto.engines.vscode}"/></Properties></Metadata>
<Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/>
<Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets>
</PackageManifest>`;
const tipos = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension=".json" ContentType="application/json"/><Default Extension=".vsixmanifest" ContentType="text/xml"/></Types>`;

/** Zip sem compressão: [[nome, texto], ...] → Buffer. */
function zip(arquivos) {
  const partes = [];
  const indice = [];
  let pos = 0;
  for (const [nome, texto] of arquivos) {
    const n = Buffer.from(nome);
    const d = Buffer.from(texto);
    const comum = Buffer.alloc(26);
    comum.writeUInt16LE(20, 0); // versão
    comum.writeUInt16LE(0x800, 2); // nomes em UTF-8
    comum.writeUInt16LE(0x21, 8); // 1980-01-01: o pacote sai igual toda vez
    comum.writeUInt32LE(crc32(d), 10);
    comum.writeUInt32LE(d.length, 14);
    comum.writeUInt32LE(d.length, 18);
    comum.writeUInt16LE(n.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), comum, n, d]);
    const fim = Buffer.alloc(14);
    fim.writeUInt32LE(pos, 10);
    indice.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00'), comum, fim, n]));
    partes.push(local);
    pos += local.length;
  }
  const ind = Buffer.concat(indice);
  const final = Buffer.alloc(22);
  final.write('PK\x05\x06', 0, 'latin1');
  final.writeUInt16LE(arquivos.length, 8);
  final.writeUInt16LE(arquivos.length, 10);
  final.writeUInt32LE(ind.length, 12);
  final.writeUInt32LE(pos, 16);
  return Buffer.concat([...partes, ind, final]);
}

if (process.argv[1] && import.meta.filename.toLowerCase() === process.argv[1].toLowerCase()) {
  const destino = new URL('agenda-tema.vsix', import.meta.url);
  writeFileSync(destino, zip([
    ['extension.vsixmanifest', vsix],
    ['[Content_Types].xml', tipos],
    ['extension/package.json', JSON.stringify(manifesto, null, 2)],
    ['extension/themes/agenda-color-theme.json', JSON.stringify(tema, null, 2)],
  ]));
  console.log('agenda-tema.vsix pronto');
}
