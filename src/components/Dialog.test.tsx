// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRef } from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Dialog } from './Dialog.tsx';

describe('Dialog', () => {
  afterEach(() => {
    cleanup();
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <Dialog titleId="title" onClose={onClose}>
        <h2 id="title">Rename</h2>
      </Dialog>,
    );

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes on a click on the overlay around the panel', () => {
    const onClose = vi.fn();
    render(
      <Dialog titleId="title" onClose={onClose}>
        <h2 id="title">Rename</h2>
      </Dialog>,
    );

    fireEvent.click(screen.getByRole('dialog').parentElement!);

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('stays open on a click inside the panel', () => {
    const onClose = vi.fn();
    render(
      <Dialog titleId="title" onClose={onClose}>
        <h2 id="title">Rename</h2>
        <p>Give the graph a new name.</p>
      </Dialog>,
    );

    fireEvent.click(screen.getByText('Give the graph a new name.'));
    fireEvent.click(screen.getByRole('dialog'));

    expect(onClose).not.toHaveBeenCalled();
  });

  it('takes its name from the element with titleId', () => {
    render(
      <Dialog titleId="rename-title" onClose={() => {}}>
        <h2 id="rename-title">Rename</h2>
      </Dialog>,
    );

    expect(screen.getByRole('dialog', { name: 'Rename' })).toBeTruthy();
  });

  it('takes its description from the element with describedBy', () => {
    render(
      <Dialog titleId="title" describedBy="rename-hint" onClose={() => {}}>
        <h2 id="title">Rename</h2>
        <p id="rename-hint">Give the graph a new name.</p>
      </Dialog>,
    );

    expect(screen.getByRole('dialog', { description: 'Give the graph a new name.' })).toBeTruthy();
  });

  it('passes its own keys to onKeyDown and none to the page behind', () => {
    const onKeyDown = vi.fn();
    const pageKeyDown = vi.fn();
    document.addEventListener('keydown', pageKeyDown);
    render(
      <Dialog titleId="title" onClose={() => {}} onKeyDown={onKeyDown}>
        <h2 id="title">Rename</h2>
        <input aria-label="Name" />
      </Dialog>,
    );

    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter' });
    document.removeEventListener('keydown', pageKeyDown);

    expect(onKeyDown).toHaveBeenCalledWith(expect.objectContaining({ key: 'Enter' }));
    expect(pageKeyDown).not.toHaveBeenCalled();
  });

  it('forwards its ref to the panel', () => {
    const ref = createRef<HTMLDivElement>();
    render(
      <Dialog ref={ref} titleId="title" onClose={() => {}}>
        <h2 id="title">Rename</h2>
      </Dialog>,
    );

    expect(ref.current).toBe(screen.getByRole('dialog'));
  });
});
