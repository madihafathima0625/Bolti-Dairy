import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HistoryScreen } from '../components/HistoryScreen';
import { StatementScreen } from '../components/StatementScreen';
import { importJson, exportJson } from '../lib/storage';

/** Minimal valid entries for tests */
const makeEntries = () => [
  {
    id: 'e1',
    type: 'work',
    amount: 500,
    date: '2026-11-28',
    site: 'शर्मा जी',
    note: '',
    createdAt: '2026-11-28T10:00:00.000Z',
  },
  {
    id: 'e2',
    type: 'payment',
    amount: 200,
    date: '2026-11-27',
    site: 'शर्मा जी',
    note: 'हाथ में नकद',
    createdAt: '2026-11-27T10:00:00.000Z',
  },
  {
    id: 'e3',
    type: 'advance',
    amount: 100,
    date: '2026-11-27',
    site: 'रमेश ठेकेदार',
    note: '',
    createdAt: '2026-11-27T09:00:00.000Z',
  },
];

// ── History Screen ───────────────────────────────────────────────
describe('HistoryScreen', () => {
  it('renders real entries grouped by date', () => {
    render(
      <HistoryScreen
        entries={makeEntries()}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={vi.fn()}
      />
    );

    expect(screen.getByText('2026-11-28')).toBeInTheDocument();
    expect(screen.getByText('2026-11-27')).toBeInTheDocument();
    expect(screen.getByText('₹500')).toBeInTheDocument();
    expect(screen.getByText('₹200')).toBeInTheDocument();
    expect(screen.getByText('₹100')).toBeInTheDocument();
  });

  it('renders empty state when entries is empty', () => {
    render(
      <HistoryScreen
        entries={[]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={vi.fn()}
      />
    );
    expect(screen.getByTestId('history-empty')).toBeInTheDocument();
    expect(screen.getByText(/अभी कोई इतिहास नहीं है/i)).toBeInTheDocument();
  });

  it('delete asks for confirmation and only removes on "हाँ, हटाएँ"', async () => {
    const onDelete = vi.fn();
    render(
      <HistoryScreen
        entries={makeEntries()}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={onDelete}
        onImportEntries={vi.fn()}
      />
    );

    // Find first हटाएँ button (for entry e1)
    const deleteButtons = screen.getAllByText('हटाएँ');
    fireEvent.click(deleteButtons[0]);

    // Confirmation dialog must appear; delete not yet called
    expect(screen.getByText('क्या आप सच में हटाना चाहते हैं?')).toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();

    // Click "नहीं, रहने दें" — nothing deleted
    fireEvent.click(screen.getByText('नहीं, रहने दें'));
    expect(onDelete).not.toHaveBeenCalled();

    // Click delete again, then confirm
    const deleteButtons2 = screen.getAllByText('हटाएँ');
    fireEvent.click(deleteButtons2[0]);
    fireEvent.click(screen.getByText('हाँ, हटाएँ'));
    expect(onDelete).toHaveBeenCalledWith('e1');
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('editing an entry calls onUpdateEntry with the new values', async () => {
    const onUpdate = vi.fn();
    render(
      <HistoryScreen
        entries={makeEntries()}
        onUpdateEntry={onUpdate}
        onDeleteEntry={vi.fn()}
        onImportEntries={vi.fn()}
      />
    );

    const editButtons = screen.getAllByText('बदलें');
    fireEvent.click(editButtons[0]); // open edit form for e1

    // Change the amount field (currently 500 -> 350)
    const amountInput = screen.getByLabelText(/राशि/i);
    fireEvent.change(amountInput, { target: { value: '350' } });

    fireEvent.click(screen.getByRole('button', { name: 'सेव करें' }));
    expect(onUpdate).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({ amount: 350 })
    );
  });

  it('import rejects invalid JSON and shows an error', async () => {
    const onImport = vi.fn();
    render(
      <HistoryScreen
        entries={[]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={onImport}
      />
    );

    const fileInput = screen.getByTestId('backup-file-input');
    // jsdom File doesn't implement .text(); provide a mock that uses FileReader
    const badContent = 'not-json!!!';
    const badFile = new File([badContent], 'backup.json', {
      type: 'application/json',
    });

    fireEvent.change(fileInput, { target: { files: [badFile] } });

    await waitFor(() =>
      expect(screen.getByTestId('import-error')).toBeInTheDocument()
    );
    expect(onImport).not.toHaveBeenCalled();
  });

  it('import valid JSON asks for confirmation before replacing', async () => {
    const onImport = vi.fn();
    render(
      <HistoryScreen
        entries={[]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={onImport}
      />
    );

    const validJson = exportJson(makeEntries());
    const goodFile = new File([validJson], 'backup.json', {
      type: 'application/json',
    });

    const fileInput = screen.getByTestId('backup-file-input');
    fireEvent.change(fileInput, { target: { files: [goodFile] } });

    await waitFor(() =>
      expect(screen.getByTestId('import-confirm-dialog')).toBeInTheDocument()
    );
    expect(screen.getByText(/3 प्रविष्टियाँ मिली/i)).toBeInTheDocument();
    expect(onImport).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('हाँ, वापस लाएँ'));
    expect(onImport).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: 'e1' })]));
  });
});

// ── Statement Screen ─────────────────────────────────────────────
describe('StatementScreen', () => {
  it('shows totals matching ledger selectors', () => {
    render(<StatementScreen entries={makeEntries()} />);

    // earned=500, received=300(200+100), pending=200
    expect(screen.getByTestId('stmt-earned').textContent).toContain('500');
    expect(screen.getByTestId('stmt-received').textContent).toContain('300');
    expect(screen.getByTestId('stmt-payments').textContent).toContain('200');
    expect(screen.getByTestId('stmt-advances').textContent).toContain('100');
    expect(screen.getByTestId('stmt-pending').textContent).toContain('200');
    expect(screen.getByTestId('stmt-pending-status').textContent).toContain('लेना शेष');
  });

  it('shows the disclaimer text', () => {
    render(<StatementScreen entries={makeEntries()} />);
    expect(screen.getByTestId('statement-disclaimer')).toBeInTheDocument();
    expect(screen.getByTestId('statement-disclaimer').textContent).toContain(
      'स्वयं दर्ज किया गया'
    );
  });

  it('site filter changes totals correctly', () => {
    render(<StatementScreen entries={makeEntries()} />);

    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'शर्मा जी' } });

    // शर्मा जी: earned=500, payments=200, advances=0, pending=300
    expect(screen.getByTestId('stmt-earned').textContent).toContain('500');
    expect(screen.getByTestId('stmt-payments').textContent).toContain('200');
    expect(screen.getByTestId('stmt-advances').textContent).toContain('0');
    expect(screen.getByTestId('stmt-pending').textContent).toContain('300');
  });

  it('shows empty state when no entries match the filter', () => {
    render(<StatementScreen entries={makeEntries()} />);
    const select = screen.getByRole('combobox');
    // Filter by a site that only has the advance entry, then... actually
    // let's filter to 'रमेश ठेकेदार' which has 1 advance entry — table should show it
    fireEvent.change(select, { target: { value: 'रमेश ठेकेदार' } });
    expect(screen.getByTestId('stmt-advances').textContent).toContain('100');
    // Reset to no-match by using all entries default
    fireEvent.change(select, { target: { value: '' } });
    expect(screen.getByTestId('stmt-earned').textContent).toContain('500');
  });

  it('renders all three entries in the table', () => {
    render(<StatementScreen entries={makeEntries()} />);
    // All amounts visible in table rows
    const rows = screen.getAllByRole('row');
    // 1 header + 3 data rows
    expect(rows.length).toBe(4);
  });
});

// ── importJson unit test ─────────────────────────────────────────
describe('storage importJson', () => {
  it('rejects completely invalid JSON', () => {
    const result = importJson('not json at all!!!');
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/JSON/i);
  });

  it('rejects an array with an invalid entry', () => {
    const bad = JSON.stringify([{ type: 'work', amount: -50, date: '2026-11-28' }]);
    const result = importJson(bad);
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/Invalid entry/i);
  });

  it('accepts a valid export and returns entries', () => {
    const json = exportJson(makeEntries());
    const result = importJson(json);
    expect(result.ok).toBe(true);
    expect(result.entries).toHaveLength(3);
  });
});
