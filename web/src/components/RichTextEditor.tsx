import { useEffect, useRef } from 'react';
import {
  Button,
  Divider,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Tooltip,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import {
  LinkDismissRegular,
  LinkRegular,
  TextBulletListLtrRegular,
  TextClearFormattingRegular,
  TextNumberListLtrRegular,
  TextBoldRegular,
  TextItalicRegular,
  TextUnderlineRegular,
  TextStrikethroughRegular,
  TextColorRegular,
  HighlightRegular,
  TableRegular,
  ImageRegular,
} from '@fluentui/react-icons';

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    ':focus-within': { borderTopColor: tokens.colorBrandStroke1, borderRightColor: tokens.colorBrandStroke1, borderBottomColor: tokens.colorBrandStroke1, borderLeftColor: tokens.colorBrandStroke1 },
  },
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    gap: '2px',
    padding: '4px 8px',
    backgroundColor: tokens.colorNeutralBackground2,
    borderBottom: `2px solid ${tokens.colorNeutralStroke2}`,
  },
  divider: { height: '20px', flexGrow: 0 },
  editor: {
    minHeight: '160px',
    maxHeight: '240px',
    padding: '8px 12px',
    outlineStyle: 'none',
    overflowY: 'auto',
    '& h1, & h2, & h3, & p, & ul, & ol': { marginTop: 0, marginBottom: '8px' },
    '& a': { color: tokens.colorBrandForegroundLink },
  },
});

const ALLOWED_TAGS = new Set([
  'P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'SUB', 'SUP', 'A', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'DIV', 'SPAN',
  'BLOCKQUOTE', 'PRE', 'HR', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'CAPTION', 'IMG',
]);
/** Only these inline style properties survive (pasted email formatting), and only with plain values. */
const ALLOWED_STYLES = new Set(['color', 'background-color', 'font-weight', 'font-style', 'text-decoration', 'text-align']);
const SAFE_STYLE_VALUE = /^[#\w\s(),.%-]+$/;
/** Images are embedded as data URIs only (no external requests, so nothing can track who opened a record). */
const SAFE_IMG_SRC = /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/i;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_WIDTH = 1000;
const CELL_BORDER = 'border:1px solid #8a8886;padding:4px 8px;vertical-align:top';
const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'NOSCRIPT']);
const SAFE_HREF = /^(https?:|mailto:)/i;

/** True when the string already contains markup (otherwise it is legacy plain-text notes). */
function looksLikeHtml(value: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(value);
}

/**
 * Notes are stored as HTML, so everything is run through a whitelist before it is stored or shown in the editor:
 * only basic formatting tags survive, every attribute is dropped except a safe http(s)/mailto href on links.
 * Legacy plain-text notes are escaped and keep their line breaks.
 */
export function sanitizeHtml(value: string | null | undefined): string {
  if (!value) return '';
  const source = looksLikeHtml(value)
    ? value
    : value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>');

  const doc = new DOMParser().parseFromString(`<body>${source}</body>`, 'text/html');

  const clean = (node: Node): void => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) continue;
      if (child.nodeType !== Node.ELEMENT_NODE) {
        child.remove();
        continue;
      }
      const el = child as HTMLElement;
      if (DROP_TAGS.has(el.tagName)) {
        el.remove();
        continue;
      }
      clean(el);
      if (!ALLOWED_TAGS.has(el.tagName)) {
        el.replaceWith(...Array.from(el.childNodes));
        continue;
      }
      const href = el.tagName === 'A' ? el.getAttribute('href') : null;
      const src = el.tagName === 'IMG' ? (el.getAttribute('src') ?? '').trim() : null;
      const span = el.tagName === 'TD' || el.tagName === 'TH' ? { colspan: el.getAttribute('colspan'), rowspan: el.getAttribute('rowspan') } : null;
      const styles = Array.from(el.style ?? [])
        .filter((prop) => ALLOWED_STYLES.has(prop) && SAFE_STYLE_VALUE.test(el.style.getPropertyValue(prop)))
        .map((prop) => `${prop}:${el.style.getPropertyValue(prop).trim()}`);
      for (const attr of Array.from(el.attributes)) el.removeAttribute(attr.name);
      if (el.tagName === 'IMG') {
        if (!src || !SAFE_IMG_SRC.test(src)) {
          el.remove();
          continue;
        }
        el.setAttribute('src', src);
        el.setAttribute('alt', '');
        el.setAttribute('style', 'max-width:100%;height:auto');
        continue;
      }
      if (href && SAFE_HREF.test(href.trim())) {
        el.setAttribute('href', href.trim());
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
      for (const [name, value] of Object.entries(span ?? {})) if (value && /^\d{1,3}$/.test(value)) el.setAttribute(name, value);
      const fixed = el.tagName === 'TABLE' ? 'border-collapse:collapse;margin:4px 0' : el.tagName === 'TD' || el.tagName === 'TH' ? CELL_BORDER : '';
      const style = [fixed, ...styles].filter(Boolean).join(';');
      if (style) el.setAttribute('style', style);
    }
  };
  clean(doc.body);
  return doc.body.innerHTML;
}

/** Reads an image file as a data URI, shrinking wide images; null when unsupported or still too large. */
async function readImage(file: File): Promise<string | null> {
  if (!/^image\/(png|jpe?g|gif|webp)$/.test(file.type)) return null;
  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  let result = raw;
  try {
    if (file.type !== 'image/gif') {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('image'));
        el.src = raw;
      });
      if (img.width > MAX_IMAGE_WIDTH) {
        const canvas = document.createElement('canvas');
        canvas.width = MAX_IMAGE_WIDTH;
        canvas.height = Math.round((img.height * MAX_IMAGE_WIDTH) / img.width);
        canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
        result = canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85);
      }
    }
  } catch {
    result = raw;
  }
  return SAFE_IMG_SRC.test(result) && result.length * 0.75 <= MAX_IMAGE_BYTES ? result : null;
}

/** True when the HTML has no visible content (so an empty editor is saved as null, not "<br>"). */
export function isRichTextEmpty(html: string): boolean {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  return (doc.body.textContent ?? '').trim().length === 0 && !doc.body.querySelector('ul, ol, li, img, table');
}

/** Colours offered for text and highlight (a fixed palette keeps notes readable and the stored styles predictable). */
const TEXT_COLORS: { label: string; value: string }[] = [
  { label: 'Black', value: '#000000' },
  { label: 'Red', value: '#c50f1f' },
  { label: 'Orange', value: '#d83b01' },
  { label: 'Green', value: '#107c10' },
  { label: 'Blue', value: '#0f6cbd' },
  { label: 'Purple', value: '#5c2e91' },
  { label: 'Gray', value: '#605e5c' },
];
const HIGHLIGHT_COLORS: { label: string; value: string }[] = [
  { label: 'Yellow', value: '#ffff00' },
  { label: 'Light green', value: '#b5f5b5' },
  { label: 'Light blue', value: '#b3e0ff' },
  { label: 'Pink', value: '#ffc8e1' },
  { label: 'Orange', value: '#ffd8a8' },
  { label: 'Gray', value: '#d2d0ce' },
  { label: 'No highlight', value: 'transparent' },
];

const BLOCK_FORMATS: { label: string; tag: string }[] = [
  { label: 'Paragraph', tag: 'P' },
  { label: 'Heading 1', tag: 'H1' },
  { label: 'Heading 2', tag: 'H2' },
  { label: 'Heading 3', tag: 'H3' },
];

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  ariaLabel?: string;
  disabled?: boolean;
}

/** A small WYSIWYG editor (bold / italic / underline / headings / lists / links / tables / images) with sanitized HTML output. */
export function RichTextEditor({ value, onChange, ariaLabel = 'Rich text editor', disabled }: RichTextEditorProps) {
  const styles = useStyles();
  const ref = useRef<HTMLDivElement>(null);
  const lastEmitted = useRef<string | null>(null);

  // Push external value changes into the editor, but never while the user is typing (that would reset the caret).
  useEffect(() => {
    const el = ref.current;
    if (!el || value === lastEmitted.current) return;
    el.innerHTML = sanitizeHtml(value);
    lastEmitted.current = value;
  }, [value]);

  const emit = () => {
    const el = ref.current;
    if (!el) return;
    const html = sanitizeHtml(el.innerHTML);
    lastEmitted.current = isRichTextEmpty(html) ? '' : html;
    onChange(lastEmitted.current);
  };

  const run = (command: string, argument?: string) => {
    ref.current?.focus();
    // execCommand is deprecated but is the only built-in way to format a contentEditable; absent in some test DOMs.
    document.execCommand?.(command, false, argument);
    emit();
  };

  const applyColor = (command: 'foreColor' | 'hiliteColor', color: string) => {
    ref.current?.focus();
    // Write colours as inline CSS (not <font>) so the sanitizer keeps them.
    document.execCommand?.('styleWithCSS', false, 'true');
    document.execCommand?.(command, false, color);
    emit();
  };

  const colorMenu = (label: string, icon: React.ReactElement, command: 'foreColor' | 'hiliteColor', colors: { label: string; value: string }[]) => (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Tooltip content={label} relationship="label">
          <Button appearance="subtle" size="small" icon={icon} disabled={disabled} onMouseDown={keepSelection} />
        </Tooltip>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {colors.map((c) => (
            <MenuItem
              key={c.value}
              icon={<span aria-hidden style={{ display: 'inline-block', width: 14, height: 14, border: '1px solid #8a8886', background: c.value === 'transparent' ? 'white' : c.value }} />}
              onClick={() => applyColor(command, c.value)}
            >
              {c.label}
            </MenuItem>
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );

  const addLink = () => {
    const url = window.prompt('Link address (https://…)');
    if (url && SAFE_HREF.test(url.trim())) run('createLink', url.trim());
  };

  const insertHtml = (html: string) => {
    ref.current?.focus();
    document.execCommand?.('insertHTML', false, html);
    emit();
  };

  const insertImageFile = async (file: File) => {
    const dataUrl = await readImage(file);
    if (dataUrl) insertHtml(`<img src="${dataUrl}">`);
    else window.alert('That image is too large or is not a supported type (PNG, JPEG, GIF or WebP, up to 2 MB).');
  };

  const addTable = () => {
    const answer = window.prompt('Table size as rows x columns', '3x3');
    const match = answer?.trim().match(/^(\d{1,2})\s*[x×,]\s*(\d{1,2})$/i);
    if (!match) return;
    const rows = Math.min(Number(match[1]), 30);
    const cols = Math.min(Number(match[2]), 12);
    const row = `<tr>${'<td><br></td>'.repeat(cols)}</tr>`;
    insertHtml(`<table><tbody>${row.repeat(rows)}</tbody></table><p><br></p>`);
  };

  const fileInput = useRef<HTMLInputElement>(null);

  // Keep the text selection when a toolbar button is pressed.
  const keepSelection = (e: React.MouseEvent) => e.preventDefault();

  const tool = (label: string, icon: React.ReactElement, onClick: () => void) => (
    <Tooltip content={label} relationship="label">
      <Button appearance="subtle" size="small" icon={icon} disabled={disabled} onMouseDown={keepSelection} onClick={onClick} />
    </Tooltip>
  );

  return (
    <div className={styles.root}>
      <div className={styles.toolbar} role="toolbar" aria-label="Formatting">
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button appearance="subtle" size="small" disabled={disabled} onMouseDown={keepSelection}>Format</Button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {BLOCK_FORMATS.map((f) => (
                <MenuItem key={f.tag} onClick={() => run('formatBlock', f.tag)}>{f.label}</MenuItem>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
        <Divider vertical className={styles.divider} />
        {tool('Bold', <TextBoldRegular />, () => run('bold'))}
        {tool('Italic', <TextItalicRegular />, () => run('italic'))}
        {tool('Underline', <TextUnderlineRegular />, () => run('underline'))}
        <Divider vertical className={styles.divider} />
        {tool('Insert link', <LinkRegular />, addLink)}
        {tool('Remove link', <LinkDismissRegular />, () => run('unlink'))}
        <Divider vertical className={styles.divider} />
        {tool('Clear formatting', <TextClearFormattingRegular />, () => run('removeFormat'))}
        <Divider vertical className={styles.divider} />
        {tool('Bulleted list', <TextBulletListLtrRegular />, () => run('insertUnorderedList'))}
        {tool('Numbered list', <TextNumberListLtrRegular />, () => run('insertOrderedList'))}
        <Divider vertical className={styles.divider} />
        {colorMenu('Text color', <TextColorRegular />, 'foreColor', TEXT_COLORS)}
        {colorMenu('Highlight color', <HighlightRegular />, 'hiliteColor', HIGHLIGHT_COLORS)}
        {tool('Strikethrough', <TextStrikethroughRegular />, () => run('strikeThrough'))}
        {tool('Insert table', <TableRegular />, addTable)}
        {tool('Insert image', <ImageRegular />, () => fileInput.current?.click())}
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          hidden
          aria-label="Insert image file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void insertImageFile(file);
          }}
        />
      </div>
      <div
        ref={ref}
        className={styles.editor}
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        contentEditable={!disabled}
        suppressContentEditableWarning
        onInput={emit}
        onBlur={emit}
        // Keep pasted formatting (bold, colours, lists, tables, images) but only what the sanitizer allows.
        onPaste={(e) => {
          e.preventDefault();
          const image = Array.from(e.clipboardData.files ?? []).find((f) => f.type.startsWith('image/'));
          const html = e.clipboardData.getData('text/html');
          if (html) {
            const clean = sanitizeHtml(html);
            if (clean) {
              insertHtml(clean);
              return;
            }
          }
          if (image) {
            void insertImageFile(image);
            return;
          }
          document.execCommand?.('insertText', false, e.clipboardData.getData('text/plain'));
        }}
      />
    </div>
  );
}
