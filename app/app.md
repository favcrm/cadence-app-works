---
app: works
title: Works
version: '0.8.2'
summary: Create and edit revisioned docs, decks and sheets in your workspace.
needs:
  connections: []
  capabilities: {}
  requires:
    contracts:
      app-screens: [1]
      screen-records: [1]
      screen-startup: [1]
      app-storage: [1]
listing:
  tagline: Revisioned docs, decks and sheets for your workspace
  icon: assets/works.svg
  category: operations
  tags:
    - documents
  publisher:
    name: Cadence
  about: Works keeps revisioned docs, decks and sheets in your workspace. Create and edit rich documents with tables, formula-driven spreadsheets, and multi-slide decks; import and export PDF, DOCX, XLSX, PPTX, Markdown, CSV, and HTML; restore trashed items or earlier versions; and submit deliverables straight to Workspace Documents.
  can:
    - Browse and read docs, decks and sheets as a workspace member
    - Create, edit, trash, restore and inspect version history as a workspace owner
    - Import and export PDF, DOCX, XLSX, PPTX, Markdown, CSV, and HTML deliverables
    - Submit finalized PDF or Office deliverables to Workspace Documents for approval
  screenshots: []
  setup: []
  data:
    stores:
      - Docs, decks and sheets stored in your workspace, along with their version history.
    personal: true
  i18n:
    zh-HK:
      title: Works 文件工作台
      tagline: 於工作區建立及編輯備有版本紀錄的文件、簡報與試算表
      summary: 在工作區內建立及編輯備有版本紀錄的文件、簡報與試算表，支援多種格式匯入匯出、還原舊版本及提交交付檔案。
      about: Works 文件工作台在你的工作區內集中管理備有版本紀錄的文件、簡報與試算表。你可以建立及編輯含表格的富文本文件、支援公式計算的試算表以及多頁簡報；匯入與匯出 PDF、DOCX、XLSX、PPTX、Markdown、CSV 及 HTML 檔案；隨時從垃圾桶還原項目或回復較早版本；並將定稿交付檔案直接提交至工作區文件庫進行審批。
      can:
        - 以工作區成員身份瀏覽及閱讀文件、簡報與試算表
        - 以工作區擁有人身份建立、編輯、移至垃圾桶、還原及查閱版本紀錄
        - 匯入及匯出 PDF、DOCX、XLSX、PPTX、Markdown、CSV 及 HTML 檔案
        - 將定稿的 PDF 或 Office 交付檔案直接提交至工作區文件庫審批
    zh-TW:
      title: Works 文件工作台
      tagline: 在工作區建立與編輯具備版本紀錄的文件、簡報及試算表
      summary: 在工作區內建立與編輯具備版本紀錄的文件、簡報及試算表，支援多種格式匯入匯出、還原舊版本與提交交付檔案。
      about: Works 文件工作台在你的工作區內集中管理具備版本紀錄的文件、簡報及試算表。你可以建立與編輯含表格的富文本文件、支援公式運算的試算表以及多頁簡報；匯入與匯出 PDF、DOCX、XLSX、PPTX、Markdown、CSV 及 HTML 檔案；隨時從垃圾桶還原項目或回復先前版本；並將定稿交付檔案直接提交至工作區文件庫進行核准。
      can:
        - 以工作區成員身分瀏覽與閱讀文件、簡報及試算表
        - 以工作區負責人身分建立、編輯、移至垃圾桶、還原及檢視版本紀錄
        - 匯入與匯出 PDF、DOCX、XLSX、PPTX、Markdown、CSV 及 HTML 檔案
        - 將定稿的 PDF 或 Office 交付檔案直接提交至工作區文件庫核准
---
# Works

Works stores revisioned docs, decks and sheets in the hosted workspace. The
screen at `screens/works/` reads and edits through the `screen-records.v1`
host operations only. This release does not support review or export.

The `document-draft` workflow produces local draft text. It does not mutate
Works or approve content.

## App-owned storage (0.3.0, AOS-384)

This package owns its logical content schema. `app-storage.json` declares
`app-storage/v1` at `schema_version` 1 with one ordered migration under
`storage/`; the migration's `sha256` is the exact raw-byte digest of that file.
A host refuses the package if the migration is missing or its bytes differ from
the declared hash, and `needs.requires.contracts` must list `app-storage: [1]`
for the descriptor to install at all. `record_kind` is `document`.

The descriptor declares `default_table: null`, no `record_search_columns` and no
`record_write_schema`. There is no generic record list/show/create/update bridge
for Works: the generic read path would bypass the host's trash, revision and
review projection, and a generic write would bypass revision, review and export
authority. A trusted host adapter resolves the explicit logical `documents`
handle, and the nine `works.*` operations are the only interface.

The `documents` table holds only the material the screen reads and writes:
`kind` (`doc`, `deck`, `sheet`), `title`, `tags` and the kind payload columns
`blocks` (doc), `slides` (deck) and `columns`/`rows` (sheet). The host owns the
reserved `id`, `context_id`, `revision`, `created_at` and `updated_at` columns,
plus every owner/author, review, approval, export, trash and history record.
Those authority fields are not app columns, are absent from `app-storage.json`,
and cannot be written through the package.

A flattened row is storage, not the content value: the host reconstructs the
native content object for the kind (`{blocks}`, `{slides}` or `{columns, rows}`)
and omits the other payload columns entirely. Null irrelevant fields must not
enter that object, because the content digest is computed over the native
`{kind,title,content}` value and must match the stored revision digest.

Native Cadence has no app-storage execution runtime and refuses the
syntactically valid `app-storage: [1]` requirement. On the hosted AgenticOS
board (AOS-399) the host serves `works.query`, `works.get`, `works.create`,
`works.patch`, `works.trash` and `works.restore` over this table and keeps the
owner, revisions, review state and trash flag in its own tables; only a board
owner writes. `works.request_review`, `works.review` and `works.export` answer
`review_unavailable` until that host has a verified second-reviewer authority
and the host-drawn review/export confirmation. The offline check in
`scripts/check-scaffold.mjs` proves member shape, checksums and the content
boundary only.
