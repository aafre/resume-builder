// src/hooks/editor/__tests__/useUnifiedDragDrop.test.ts
// Tests for useUnifiedDragDrop hook

import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { DragStartEvent, DragEndEvent } from '@dnd-kit/core';
import { useUnifiedDragDrop } from '../useUnifiedDragDrop';
import { Section } from '../../../types';

const createSection = (id: string): Section => ({
  id,
  name: `Section ${id}`,
  type: 'text',
  content: '',
});

const createDragStartEvent = (id: string) =>
  ({ active: { id } }) as unknown as DragStartEvent;

const createDragEndEvent = (activeId: string, overId: string) =>
  ({ active: { id: activeId }, over: { id: overId } }) as unknown as DragEndEvent;

const [a, b, c] = ['a', 'b', 'c'].map(createSection);

const setup = (initialSections: Section[]) => {
  const setSections = vi.fn();
  const hook = renderHook(
    ({ sections }: { sections: Section[] }) =>
      useUnifiedDragDrop({ sections, setSections }),
    { initialProps: { sections: initialSections } }
  );

  /** Sections after the updater passed to setSections is applied to `prev` */
  const applyUpdate = (prev: Section[]) =>
    (setSections.mock.calls[0][0] as (prev: Section[]) => Section[])(prev);

  return { ...hook, setSections, applyUpdate };
};

describe('useUnifiedDragDrop', () => {
  it('keeps the drag handlers stable when sections change', () => {
    const { result, rerender } = setup([a, b]);
    const { handleDragStart, handleDragEnd } = result.current;

    rerender({ sections: [b, a, c] });

    expect(result.current.handleDragStart).toBe(handleDragStart);
    expect(result.current.handleDragEnd).toBe(handleDragEnd);
  });

  it('previews the section from the latest sections', () => {
    const { result, rerender } = setup([a, b]);
    const { handleDragStart } = result.current;

    rerender({ sections: [a, b, c] });
    act(() => handleDragStart(createDragStartEvent('c')));

    expect(result.current.draggedSection).toEqual(c);
  });

  it('reorders sections by their latest positions', () => {
    const { result, rerender, setSections, applyUpdate } = setup([a, b, c]);
    const { handleDragEnd } = result.current;

    rerender({ sections: [c, a, b] });
    act(() => handleDragEnd(createDragEndEvent('c', 'b')));

    expect(setSections).toHaveBeenCalledTimes(1);
    expect(applyUpdate([c, a, b]).map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });

  it('routes item reorders to the handler registered for the section', () => {
    const { result, setSections } = setup([a, b]);
    const onReorder = vi.fn();

    act(() => result.current.registerItemHandler('a', onReorder));
    act(() => result.current.handleDragEnd(createDragEndEvent('a-item-0', 'a-item-2')));

    expect(onReorder).toHaveBeenCalledWith(0, 2);
    expect(setSections).not.toHaveBeenCalled();
  });
});
