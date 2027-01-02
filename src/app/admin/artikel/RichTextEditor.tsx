'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { EditorContent, useEditor, useEditorState, type Editor, type JSONContent } from '@tiptap/react';
import {
  Bold,
  Code,
  Code2,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Undo2,
  Unlink,
} from 'lucide-react';

import { createArticleExtensions } from '@/lib/article-editor-extensions';
import {
  MAX_ARTICLE_BODY_CHARS,
  countCharacters,
  countWords,
  normalizeMarkdown,
} from '@/lib/article-markdown';
import { collectUnsupportedNodes, docToMarkdown, type ProseMirrorNode } from '@/lib/article-serializer';
import { markdownToDoc } from '@/lib/article-doc';
import formStyles from '../form.module.css';
import styles from './editor.module.css';

/**
 * Editor artikel berbasis Tiptap.
 *
 * KONTRAK SIMPANAN: nilai yang dikirim ke server tetap **Markdown**, lewat
 * `<input type="hidden" name={name}>`. Editor hanya lapisan tampilan; format
 * yang tersimpan di `Article.body` tidak berubah, sehingga halaman publik,
 * sitemap, dan cache HTML tidak perlu tahu editor ini ada.
 *
 * ARAH DATA:
 *   markdown → `markdownToDoc` → dokumen ProseMirror → editor
 *   editor → `docToMarkdown` → markdown → input tersembunyi
 *
 * `docToMarkdown` sengaja dipakai, bukan `editor.getHTML()`: serializer kita
 * sudah menormalkan output (tanpa trailing space, maksimal satu baris kosong)
 * sehingga hash cache HTML stabil antar penyimpanan.
 */

type Props = {
  /** Nama field di FormData. Harus `body` agar cocok dengan server action. */
  name: string;
  /** Markdown awal dari DB (atau string kosong untuk artikel baru). */
  defaultValue: string;
  /** Pesan kesalahan dari server untuk field ini. */
  error?: string;
  /** Id elemen input tersembunyi, dipakai `aria-describedby` label. */
  id?: string;
};

const EMPTY_DOC: ProseMirrorNode = { type: 'doc', content: [{ type: 'paragraph' }] };

/** Panel kecil untuk memasukkan URL tautan/gambar. */
type PanelKind = 'link' | 'image';

export default function RichTextEditor({ name, defaultValue, error, id }: Props) {
  const doc = useMemo(() => markdownToDoc(defaultValue), [defaultValue]);
  const [markdown, setMarkdown] = useState(() => normalizeMarkdown(defaultValue));
  const [panel, setPanel] = useState<PanelKind | null>(null);
  const [urlValue, setUrlValue] = useState('');
  const [altValue, setAltValue] = useState('');
  const urlInputRef = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    // SSR: editor baru dipasang setelah hidrasi. Tanpa ini, HTML server dan
    // klien berbeda dan React memunculkan hydration mismatch.
    immediatelyRender: false,
    extensions: createArticleExtensions(),
    // `markdownToDoc` mengembalikan JSON bertipe `ProseMirrorNode` (attrs boleh
    // `null`), sedangkan Tiptap memakai `JSONContent` (attrs `undefined`).
    // Bentuk runtime-nya identik — `null` dan `undefined` sama-sama berarti
    // "tidak ada atribut" bagi ProseMirror — jadi cast ini hanya soal tipe.
    content: doc as unknown as JSONContent,
    editorProps: {
      attributes: {
        class: styles.prose,
        // `id` dipasang di sini, bukan di input tersembunyi: hanya elemen inilah
        // yang bisa difokuskan, sehingga `<label for>` benar-benar menunjuk
        // area tulis dan klik pada label memindahkan kursor ke dalam artikel.
        ...(id ? { id } : {}),
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'Isi artikel',
        spellcheck: 'true',
      },
    },
    onUpdate: ({ editor: instance }) => {
      const json = instance.getJSON() as unknown as ProseMirrorNode;
      setMarkdown(docToMarkdown(json));

      if (process.env.NODE_ENV !== 'production') {
        // Jaring pengaman: extension yang tidak dikenal serializer akan hilang
        // saat simpan. Lebih baik berisik di konsol saat pengembangan.
        const unsupported = collectUnsupportedNodes(json);
        if (unsupported.length > 0) {
          console.warn('[editor] node/mark tanpa dukungan serializer:', unsupported.join(', '));
        }
      }
    },
  });

  // Fokus otomatis ke kolom URL saat panel dibuka.
  useEffect(() => {
    if (panel !== null) urlInputRef.current?.focus();
  }, [panel]);

  const openPanel = useCallback(
    (kind: PanelKind) => {
      if (panel === kind) {
        setPanel(null);
        return;
      }
      const current = editor?.getAttributes(kind) as { href?: string; src?: string } | undefined;
      setAltValue('');
      setUrlValue(kind === 'link' ? (current?.href ?? '') : (current?.src ?? ''));
      setPanel(kind);
    },
    [editor, panel],
  );

  const applyPanel = useCallback(() => {
    if (!editor) return;
    const url = urlValue.trim();
    if (url === '') {
      setPanel(null);
      return;
    }

    if (panel === 'link') {
      editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    } else if (panel === 'image') {
      const alt = altValue.trim();
      editor.chain().focus().setImage({ src: url, ...(alt === '' ? {} : { alt }) }).run();
    }
    setPanel(null);
  }, [altValue, editor, panel, urlValue]);

  const stats = useMemo(
    () => ({ words: countWords(markdown), chars: countCharacters(markdown) }),
    [markdown],
  );

  const overLimit = stats.chars > MAX_ARTICLE_BODY_CHARS;

  return (
    <div className={styles.wrap} data-invalid={error ? true : undefined}>
      <input type="hidden" id={id} name={name} value={markdown} />

      <div className={styles.frame}>
        {editor ? (
          <Toolbar editor={editor} panel={panel} onTogglePanel={openPanel} />
        ) : (
          <div className={styles.toolbarSkeleton} aria-hidden="true" />
        )}

        {panel !== null ? (
          <div className={styles.panel}>
            <input
              ref={urlInputRef}
              type="text"
              className={styles.panelInput}
              value={urlValue}
              onChange={(event) => setUrlValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  applyPanel();
                }
                if (event.key === 'Escape') setPanel(null);
              }}
              placeholder={
                panel === 'link' ? 'https://… atau /perangkat/slug' : '/uploads/artikel/foto.jpg'
              }
              aria-label={panel === 'link' ? 'URL tautan' : 'URL gambar'}
            />
            {panel === 'image' ? (
              <input
                type="text"
                className={styles.panelInput}
                value={altValue}
                onChange={(event) => setAltValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    applyPanel();
                  }
                  if (event.key === 'Escape') setPanel(null);
                }}
                placeholder="Teks alternatif (alt)"
                aria-label="Teks alternatif gambar"
              />
            ) : null}
            <div className={styles.panelActions}>
              <button type="button" className={styles.panelPrimary} onClick={applyPanel}>
                Terapkan
              </button>
              <button type="button" className={styles.panelGhost} onClick={() => setPanel(null)}>
                Batal
              </button>
            </div>
          </div>
        ) : null}

        <div className={styles.canvasWrap}>
          <EditorContent editor={editor} className={styles.canvas} />

          {/* Placeholder dirender React, bukan lewat extension: isinya cuma teks
              bantu, jadi tidak perlu ketergantungan tambahan. Disembunyikan
              begitu ada isi supaya tidak menutupi kursor. */}
          {markdown === '' ? (
            <div className={styles.placeholder} aria-hidden="true">
              Mulai tulis isi artikel… Gunakan toolbar di atas untuk menebalkan
              teks, membuat judul bagian, daftar, tautan, atau menyisipkan gambar.
            </div>
          ) : null}
        </div>
      </div>

      <div className={styles.meta}>
        <span>
          {stats.words.toLocaleString('id-ID')} kata · {stats.chars.toLocaleString('id-ID')}/
          {MAX_ARTICLE_BODY_CHARS.toLocaleString('id-ID')} karakter
        </span>
        {overLimit ? (
          <span className={styles.metaWarn}>Isi melebihi batas maksimal.</span>
        ) : (
          <span className={styles.metaHint}>
            Markdown tersimpan otomatis saat artikel disimpan.
          </span>
        )}
      </div>

      {error ? (
        <p className={formStyles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/* ============================================================
   Toolbar
   ============================================================ */

type ToolbarState = {
  bold: boolean;
  italic: boolean;
  strike: boolean;
  code: boolean;
  h2: boolean;
  h3: boolean;
  bulletList: boolean;
  orderedList: boolean;
  blockquote: boolean;
  codeBlock: boolean;
  link: boolean;
  canUndo: boolean;
  canRedo: boolean;
};

function Toolbar({
  editor,
  panel,
  onTogglePanel,
}: {
  editor: Editor;
  panel: PanelKind | null;
  onTogglePanel: (kind: PanelKind) => void;
}) {
  // `useEditorState` berlangganan hanya pada nilai yang dipakai toolbar, jadi
  // mengetik di editor tidak me-render ulang seluruh form.
  const state = useEditorState({
    editor,
    selector: ({ editor: instance }): ToolbarState => ({
      bold: instance.isActive('bold'),
      italic: instance.isActive('italic'),
      strike: instance.isActive('strike'),
      code: instance.isActive('code'),
      h2: instance.isActive('heading', { level: 2 }),
      h3: instance.isActive('heading', { level: 3 }),
      bulletList: instance.isActive('bulletList'),
      orderedList: instance.isActive('orderedList'),
      blockquote: instance.isActive('blockquote'),
      codeBlock: instance.isActive('codeBlock'),
      link: instance.isActive('link'),
      canUndo: instance.can().undo(),
      canRedo: instance.can().redo(),
    }),
  });

  if (!state) return <div className={styles.toolbarSkeleton} aria-hidden="true" />;

  const chain = () => editor.chain().focus();

  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Pemformatan teks">
      <Group>
        <ToolButton
          label="Tebal"
          active={state.bold}
          onClick={() => chain().toggleBold().run()}
          icon={<Bold size={17} strokeWidth={2.2} />}
        />
        <ToolButton
          label="Miring"
          active={state.italic}
          onClick={() => chain().toggleItalic().run()}
          icon={<Italic size={17} strokeWidth={2.2} />}
        />
        <ToolButton
          label="Coret"
          active={state.strike}
          onClick={() => chain().toggleStrike().run()}
          icon={<Strikethrough size={17} strokeWidth={2.2} />}
        />
        <ToolButton
          label="Kode sebaris"
          active={state.code}
          onClick={() => chain().toggleCode().run()}
          icon={<Code size={17} strokeWidth={2.2} />}
        />
      </Group>

      <Group>
        <ToolButton
          label="Judul bagian (H2)"
          active={state.h2}
          onClick={() => chain().toggleHeading({ level: 2 }).run()}
          icon={<Heading2 size={17} strokeWidth={2.2} />}
        />
        <ToolButton
          label="Subjudul (H3)"
          active={state.h3}
          onClick={() => chain().toggleHeading({ level: 3 }).run()}
          icon={<Heading3 size={17} strokeWidth={2.2} />}
        />
      </Group>

      <Group>
        <ToolButton
          label="Daftar berbutir"
          active={state.bulletList}
          onClick={() => chain().toggleBulletList().run()}
          icon={<List size={17} strokeWidth={2.2} />}
        />
        <ToolButton
          label="Daftar bernomor"
          active={state.orderedList}
          onClick={() => chain().toggleOrderedList().run()}
          icon={<ListOrdered size={17} strokeWidth={2.2} />}
        />
        <ToolButton
          label="Kutipan"
          active={state.blockquote}
          onClick={() => chain().toggleBlockquote().run()}
          icon={<Quote size={17} strokeWidth={2.2} />}
        />
        <ToolButton
          label="Blok kode"
          active={state.codeBlock}
          onClick={() => chain().toggleCodeBlock().run()}
          icon={<Code2 size={17} strokeWidth={2.2} />}
        />
        <ToolButton
          label="Garis pemisah"
          onClick={() => chain().setHorizontalRule().run()}
          icon={<Minus size={17} strokeWidth={2.2} />}
        />
      </Group>

      <Group>
        <ToolButton
          label="Tautan"
          active={state.link || panel === 'link'}
          onClick={() => onTogglePanel('link')}
          icon={<Link2 size={17} strokeWidth={2.2} />}
        />
        <ToolButton
          label="Hapus tautan"
          disabled={!state.link}
          onClick={() => chain().extendMarkRange('link').unsetLink().run()}
          icon={<Unlink size={17} strokeWidth={2.2} />}
        />
        <ToolButton
          label="Gambar"
          active={panel === 'image'}
          onClick={() => onTogglePanel('image')}
          icon={<ImagePlus size={17} strokeWidth={2.2} />}
        />
      </Group>

      <Group>
        <ToolButton
          label="Hapus format"
          onClick={() => chain().unsetAllMarks().clearNodes().run()}
          icon={<RemoveFormatting size={17} strokeWidth={2.2} />}
        />
        <ToolButton
          label="Urungkan"
          disabled={!state.canUndo}
          onClick={() => chain().undo().run()}
          icon={<Undo2 size={17} strokeWidth={2.2} />}
        />
        <ToolButton
          label="Ulangi"
          disabled={!state.canRedo}
          onClick={() => chain().redo().run()}
          icon={<Redo2 size={17} strokeWidth={2.2} />}
        />
      </Group>
    </div>
  );
}

function Group({ children }: { children: ReactNode }) {
  return <div className={styles.group}>{children}</div>;
}

function ToolButton({
  label,
  icon,
  active = false,
  disabled = false,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      // `onMouseDown` dicegah agar seleksi teks di editor tidak hilang saat
      // tombol ditekan — kalau tidak, `toggleBold` mengenai seleksi kosong.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={styles.tool}
      data-active={active ? true : undefined}
    >
      {icon}
    </button>
  );
}

/* Dipakai tes tipe: dokumen kosong yang valid untuk Tiptap. */
export const RICH_TEXT_EMPTY_DOC = EMPTY_DOC;
