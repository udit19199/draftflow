'use client';

import type { Editor } from '@tiptap/react';
import { Button } from '@ui-sdk/react/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import { Toggle } from '@ui-sdk/react/toggle';
import {
  Bold,
  ChevronDown,
  Italic,
  List,
  ListOrdered,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from 'lucide-react';
import { useEffect, useState } from 'react';

type TextStyle = 'normal' | 'h1' | 'h2' | 'h3';

interface ToolbarState {
  style: TextStyle;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  bulletList: boolean;
  orderedList: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

const DEFAULT_STATE: ToolbarState = {
  style: 'normal',
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  bulletList: false,
  orderedList: false,
  canUndo: false,
  canRedo: false,
};

function readToolbarState(editor: Editor | null): ToolbarState {
  if (!editor) {
    return DEFAULT_STATE;
  }

  let style: TextStyle = 'normal';
  if (editor.isActive('heading', { level: 1 })) {
    style = 'h1';
  } else if (editor.isActive('heading', { level: 2 })) {
    style = 'h2';
  } else if (editor.isActive('heading', { level: 3 })) {
    style = 'h3';
  }

  return {
    style,
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    underline: editor.isActive('underline'),
    strike: editor.isActive('strike'),
    bulletList: editor.isActive('bulletList'),
    orderedList: editor.isActive('orderedList'),
    canUndo: editor.can().chain().focus().undo().run(),
    canRedo: editor.can().chain().focus().redo().run(),
  };
}

function isSameState(a: ToolbarState, b: ToolbarState): boolean {
  return (
    a.style === b.style &&
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.strike === b.strike &&
    a.bulletList === b.bulletList &&
    a.orderedList === b.orderedList &&
    a.canUndo === b.canUndo &&
    a.canRedo === b.canRedo
  );
}

function applyTextStyle(editor: Editor, style: TextStyle): void {
  const chain = editor.chain().focus();
  if (style === 'h1') {
    chain.setHeading({ level: 1 }).run();
  } else if (style === 'h2') {
    chain.setHeading({ level: 2 }).run();
  } else if (style === 'h3') {
    chain.setHeading({ level: 3 }).run();
  } else {
    chain.setParagraph().run();
  }
}

export interface EditorToolbarProps {
  editor: Editor | null;
  disabled: boolean;
}

const TOGGLE_CLASS =
  'inline-flex h-7 w-7 items-center justify-center rounded-md border-0 bg-transparent text-[#444746] shadow-none transition-colors hover:bg-[#DDE3EA] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1A73E8] disabled:cursor-not-allowed disabled:opacity-45 data-pressed:bg-[#D3E3FD] data-pressed:text-[#0B57D0]';

const ICON_BUTTON_CLASS =
  'inline-flex h-7 w-7 items-center justify-center rounded-md border-0 bg-transparent text-[#444746] shadow-none transition-colors hover:bg-[#DDE3EA] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1A73E8] disabled:cursor-not-allowed disabled:opacity-40';

const SELECT_ITEM_CLASS =
  'flex cursor-pointer items-center rounded-lg px-3 py-2 text-[#1F1F1F] outline-none transition-colors hover:bg-[#F1F3F4] data-[highlighted]:bg-[#EDF2FA] data-[selected]:bg-[#D3E3FD] data-[selected]:text-[#0B57D0]';

export function EditorToolbar({ editor, disabled }: EditorToolbarProps) {
  const [state, setState] = useState<ToolbarState>(() => readToolbarState(editor));

  useEffect(() => {
    if (!editor) {
      setState(DEFAULT_STATE);
      return;
    }

    const sync = () => {
      const next = readToolbarState(editor);
      setState((prev) => (isSameState(prev, next) ? prev : next));
    };

    sync();
    editor.on('selectionUpdate', sync);
    editor.on('transaction', sync);

    return () => {
      editor.off('selectionUpdate', sync);
      editor.off('transaction', sync);
    };
  }, [editor]);

  const controlsDisabled = disabled || !editor;

  return (
    <div className="no-print sticky top-16 z-20 bg-[#F9FBFD]/95 px-4 py-2 backdrop-blur-xs">
      <div
        role="toolbar"
        aria-label="Document formatting"
        className="no-print mx-auto flex h-10 max-w-[960px] flex-wrap items-center gap-1 rounded-full border-0 bg-[#EDF2FA] px-3 shadow-none"
      >
        <Button
          type="button"
          aria-label="Undo"
          title="Undo (⌘Z)"
          disabled={controlsDisabled || !state.canUndo}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            editor?.chain().focus().undo().run();
          }}
          className={ICON_BUTTON_CLASS}
        >
          <Undo2 className="h-4 w-4" aria-hidden="true" />
        </Button>

        <Button
          type="button"
          aria-label="Redo"
          title="Redo (⌘⇧Z)"
          disabled={controlsDisabled || !state.canRedo}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            editor?.chain().focus().redo().run();
          }}
          className={ICON_BUTTON_CLASS}
        >
          <Redo2 className="h-4 w-4" aria-hidden="true" />
        </Button>

        <span className="mx-1 h-5 w-px bg-[#C7C7C7]" aria-hidden="true" />

        <Select<TextStyle>
          value={state.style}
          disabled={controlsDisabled}
          onValueChange={(nextValue) => {
            if (nextValue && editor && !disabled) {
              applyTextStyle(editor, nextValue);
            }
          }}
        >
          <SelectTrigger
            aria-label="Text style"
            className="inline-flex h-7 min-w-[124px] items-center justify-between gap-2 rounded-md border-0 bg-transparent px-2 text-sm font-medium text-[#1F1F1F] shadow-none transition-colors hover:bg-[#DDE3EA] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1A73E8] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <SelectValue placeholder="Normal text" />
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#444746]" aria-hidden="true" />
          </SelectTrigger>

          <SelectContent
            sideOffset={6}
            className="z-50 min-w-[180px] rounded-xl border border-[#DADCE0] bg-white p-1 shadow-lg"
          >
            <SelectItem value="normal" label="Normal text" className={`${SELECT_ITEM_CLASS} text-sm`}>
              Normal text
            </SelectItem>
            <SelectItem
              value="h1"
              label="Heading 1"
              className={`${SELECT_ITEM_CLASS} text-lg font-bold`}
            >
              Heading 1
            </SelectItem>
            <SelectItem
              value="h2"
              label="Heading 2"
              className={`${SELECT_ITEM_CLASS} text-base font-semibold`}
            >
              Heading 2
            </SelectItem>
            <SelectItem
              value="h3"
              label="Heading 3"
              className={`${SELECT_ITEM_CLASS} text-sm font-semibold`}
            >
              Heading 3
            </SelectItem>
          </SelectContent>
        </Select>

        <span className="mx-1 h-5 w-px bg-[#C7C7C7]" aria-hidden="true" />

        <Toggle
          pressed={state.bold}
          disabled={controlsDisabled}
          aria-label="Bold"
          title="Bold (⌘B)"
          onMouseDown={(event) => event.preventDefault()}
          onPressedChange={() => {
            editor?.chain().focus().toggleBold().run();
          }}
          className={TOGGLE_CLASS}
        >
          <Bold className="h-4 w-4" aria-hidden="true" />
        </Toggle>

        <Toggle
          pressed={state.italic}
          disabled={controlsDisabled}
          aria-label="Italic"
          title="Italic (⌘I)"
          onMouseDown={(event) => event.preventDefault()}
          onPressedChange={() => {
            editor?.chain().focus().toggleItalic().run();
          }}
          className={TOGGLE_CLASS}
        >
          <Italic className="h-4 w-4" aria-hidden="true" />
        </Toggle>

        <Toggle
          pressed={state.underline}
          disabled={controlsDisabled}
          aria-label="Underline"
          title="Underline (⌘U)"
          onMouseDown={(event) => event.preventDefault()}
          onPressedChange={() => {
            editor?.chain().focus().toggleUnderline().run();
          }}
          className={TOGGLE_CLASS}
        >
          <Underline className="h-4 w-4" aria-hidden="true" />
        </Toggle>

        <Toggle
          pressed={state.strike}
          disabled={controlsDisabled}
          aria-label="Strikethrough"
          title="Strikethrough"
          onMouseDown={(event) => event.preventDefault()}
          onPressedChange={() => {
            editor?.chain().focus().toggleStrike().run();
          }}
          className={TOGGLE_CLASS}
        >
          <Strikethrough className="h-4 w-4" aria-hidden="true" />
        </Toggle>

        <span className="mx-1 h-5 w-px bg-[#C7C7C7]" aria-hidden="true" />

        <Toggle
          pressed={state.bulletList}
          disabled={controlsDisabled}
          aria-label="Bulleted list"
          title="Bulleted list"
          onMouseDown={(event) => event.preventDefault()}
          onPressedChange={() => {
            editor?.chain().focus().toggleBulletList().run();
          }}
          className={TOGGLE_CLASS}
        >
          <List className="h-4 w-4" aria-hidden="true" />
        </Toggle>

        <Toggle
          pressed={state.orderedList}
          disabled={controlsDisabled}
          aria-label="Numbered list"
          title="Numbered list"
          onMouseDown={(event) => event.preventDefault()}
          onPressedChange={() => {
            editor?.chain().focus().toggleOrderedList().run();
          }}
          className={TOGGLE_CLASS}
        >
          <ListOrdered className="h-4 w-4" aria-hidden="true" />
        </Toggle>
      </div>
    </div>
  );
}
