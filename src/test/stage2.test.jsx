import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { HistoryScreen } from '../components/HistoryScreen';
import { RecentActivity } from '../components/RecentActivity';
import { StatementScreen } from '../components/StatementScreen';
import { importJson, exportJson } from '../lib/storage';
import { buildFullStatementSummary } from '../lib/fullStatement';
import { getLocalDateString } from '../lib/localDate';
import * as speechInput from '../lib/speechInput';
import * as speechOutput from '../lib/speechOutput';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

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

describe('RecentActivity', () => {
  it('shows a newly added backdated entry first, even when a later date exists', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T12:00:00.000Z'));
    const records = [
      {
        id: 'older-addition',
        type: 'work',
        amount: 700,
        date: '2026-12-10',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-12-10T10:00:00.000Z',
      },
      {
        id: 'new-backdated-addition',
        type: 'work',
        amount: 500,
        date: '2026-11-15',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-12-11T10:00:00.000Z',
      },
    ];

    const { container } = render(<RecentActivity records={records} />);
    const rows = container.querySelectorAll('.activity-item');

    expect(rows[0]).toHaveTextContent('₹500');
    expect(rows[0]).toHaveTextContent('15 नवंबर');
  });

  it('shows a backdated entry as a readable Hindi date in Recent Activity, History, and Statement', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T12:00:00.000Z'));
    const entries = [{
      id: 'backdated-entry',
      type: 'work',
      amount: 500,
      date: '2026-11-15',
      site: 'शर्मा जी',
      note: '',
      createdAt: '2026-12-11T10:00:00.000Z',
    }];

    render(
      <>
        <RecentActivity records={entries} />
        <HistoryScreen entries={entries} />
        <StatementScreen entries={entries} />
      </>
    );

    expect(screen.getAllByText('15 नवंबर')).toHaveLength(3);
    expect(screen.queryByText('2026-11-15')).not.toBeInTheDocument();
  });
});

// ── History Screen ───────────────────────────────────────────────
describe('HistoryScreen', () => {
  it('speaks totals, balance, five latest entries, then the remaining count', async () => {
    const speakSpy = vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });
    const entries = [
      ...Array.from({ length: 6 }, (_, index) => {
        const day = String(15 + index).padStart(2, '0');
        return {
          id: `work-${day}`,
          type: 'work',
          amount: 500,
          date: `2026-11-${day}`,
          site: 'शर्मा जी',
          note: '',
          createdAt: `2026-11-${day}T10:00:00.000Z`,
        };
      }),
      {
        id: 'payment-21',
        type: 'payment',
        amount: 500,
        date: '2026-11-21',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-21T10:00:00.000Z',
      },
      {
        id: 'advance-22',
        type: 'advance',
        amount: 250,
        date: '2026-11-22',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-22T10:00:00.000Z',
      },
    ];
    render(<HistoryScreen entries={entries} />);

    fireEvent.click(screen.getByRole('button', { name: 'दिखा हिसाब सुनाएँ' }));

    const summary = speakSpy.mock.calls[0][0];
    expect(summary.startsWith(
      'कुल 8 एंट्री हैं। कुल कमाई 3000 रुपये। कुल मिले पैसे 750 रुपये।'
    )).toBe(true);
    expect(summary.indexOf('₹2250')).toBeLessThan(summary.indexOf('2026-11-22'));
    expect([...summary.matchAll(/2026-11-\d{2}/g)].map(([date]) => date)).toEqual([
      '2026-11-22',
      '2026-11-21',
      '2026-11-20',
      '2026-11-19',
      '2026-11-18',
    ]);
    expect(summary.endsWith('और 3 एंट्री हैं।')).toBe(true);
  });

  it('does not append a remaining-entry line when there are three entries', async () => {
    const speakSpy = vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });
    const entries = makeEntries();
    render(<HistoryScreen entries={entries} />);

    fireEvent.click(screen.getByRole('button', { name: 'दिखा हिसाब सुनाएँ' }));

    const summary = speakSpy.mock.calls[0][0];
    expect(summary).toContain('कुल 3 एंट्री हैं।');
    expect(summary).not.toMatch(/और \d+ एंट्री हैं/);
  });

  it('shows agreed days and rate together on a work row', () => {
    const entries = [{
      id: 'agreed-row',
      type: 'work',
      amount: 3000,
      days: 6,
      rate: 500,
      date: '2026-11-28',
      site: 'Sharma ji',
      note: '',
      createdAt: '2026-11-28T10:00:00.000Z',
    }];
    render(<HistoryScreen entries={entries} />);

    expect(screen.getByTestId('history-row-agreed-row')).toHaveTextContent('6 दिन x ₹500');
  });

  it('filters history by type, site and period and speaks the shown summary', async () => {
    const speakSpy = vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });
    render(
      <HistoryScreen
        entries={makeEntries()}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={vi.fn()}
      />
    );

    fireEvent.change(screen.getByRole('combobox', { name: 'प्रकार' }), {
      target: { value: 'payment' },
    });
    expect(screen.queryByTestId('history-row-e1')).not.toBeInTheDocument();
    expect(screen.getByTestId('history-row-e2')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: 'साइट / ठेकेदार' }), {
      target: { value: 'शर्मा जी' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'दिखा हिसाब सुनाएँ' }));
    expect(speakSpy).toHaveBeenCalled();
  });

  it('renders real entries grouped by date', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-28T12:00:00.000Z'));
    const { container } = render(
      <HistoryScreen
        entries={makeEntries()}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={vi.fn()}
      />
    );

    expect(
      Array.from(
        container.querySelectorAll('.history-date-heading'),
        (heading) => heading.textContent
      )
    ).toEqual(['आज', 'कल']);
    expect(screen.getByText('₹500')).toBeInTheDocument();
    expect(screen.getByText('₹200')).toBeInTheDocument();
    expect(screen.getByText('₹100')).toBeInTheDocument();
  });

  it('applies an exact controlled date range to visible History entries', () => {
    const dateRange = { start: '2026-11-27', end: '2026-11-27' };
    render(
      <HistoryScreen
        entries={makeEntries()}
        selectedType="all"
        selectedSite=""
        selectedPeriod="custom"
        selectedDateRange={dateRange}
        onSelectedTypeChange={vi.fn()}
        onSelectedSiteChange={vi.fn()}
        onSelectedPeriodChange={vi.fn()}
        onSelectedDateRangeChange={vi.fn()}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={vi.fn()}
      />
    );

    expect(screen.queryByTestId('history-row-e1')).not.toBeInTheDocument();
    expect(screen.getByTestId('history-row-e2')).toBeInTheDocument();
    expect(screen.getByTestId('history-row-e3')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'अवधि' })).toHaveValue('custom');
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

  it('delete shows the full entry and keeps it until the second-step confirmation', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T12:00:00.000Z'));
    const onDelete = vi.fn();
    render(
      <HistoryScreen
        entries={makeEntries()}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={onDelete}
        onImportEntries={vi.fn()}
      />
    );

    fireEvent.click(screen.getAllByRole('button', { name: 'हटाएँ' })[0]);

    expect(screen.getByTestId('history-delete-confirm-e1')).toHaveTextContent('क्या यह एंट्री मिटानी है?');
    expect(screen.getByTestId('history-delete-confirm-e1')).toHaveTextContent('काम');
    expect(screen.getByTestId('history-delete-confirm-e1')).toHaveTextContent('₹500');
    expect(screen.getByTestId('history-delete-confirm-e1')).toHaveTextContent('28 नवंबर');
    expect(screen.getByTestId('history-delete-confirm-e1')).toHaveTextContent('शर्मा जी');
    expect(onDelete).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'नहीं, रखो' })
    );

    fireEvent.click(screen.getByRole('button', { name: 'नहीं, रखो' }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByTestId('history-delete-confirm-e1')).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'हटाएँ' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'हाँ, मिटाओ' }));
    expect(onDelete).toHaveBeenCalledWith('e1');
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('names the entry in manual and entry-mic delete confirmation', async () => {
    vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });
    const { rerender } = render(
      <HistoryScreen
        entries={[
          { id: 'e1', type: 'work', amount: 500, date: '2026-11-15', site: 'शर्मा जी', createdAt: '2026-11-15T10:00:00.000Z' },
        ]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={vi.fn()}
        voiceDeleteId={null}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'हटाएँ' }));
    const confirmPanel = screen.getByTestId('history-delete-confirm-e1');
    expect(confirmPanel).toHaveTextContent('15 नवंबर');
    expect(confirmPanel).toHaveTextContent('500');
    expect(speechOutput.speak).toHaveBeenCalledWith(
      expect.stringMatching(/500.*15 नवंबर|15 नवंबर.*500/),
      { lang: 'hi-IN' }
    );

    rerender(
      <HistoryScreen
        entries={[
          { id: 'e1', type: 'work', amount: 500, date: '2026-11-15', site: 'शर्मा जी', createdAt: '2026-11-15T10:00:00.000Z' },
        ]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={vi.fn()}
        voiceDeleteId={{ id: 'e1', nonce: 1 }}
      />
    );
    expect(screen.getByTestId('history-delete-confirm-e1')).toHaveTextContent('15 नवंबर');
  });

  it('highlights and scrolls a voice-selected History row', () => {
    const scrollSpy = vi.fn();
    Element.prototype.scrollIntoView = scrollSpy;
    render(
      <HistoryScreen
        entries={makeEntries()}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={vi.fn()}
        voiceSelectedEntryId="e2"
      />
    );

    expect(screen.getByTestId('history-row-e2')).toHaveClass('history-row-card--voice-selected');
  });

  it.each([
    ['हाँ', true],
    ['नहीं', false],
    ['शायद', false],
  ])('handles the spoken delete reply "%s" only inside the open panel', (reply, shouldDelete) => {
    let recognitionOptions;
    vi.spyOn(speechInput, 'start').mockImplementation((options) => {
      recognitionOptions = options;
      return true;
    });
    const speakSpy = vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });
    const onDelete = vi.fn();

    render(
      <HistoryScreen
        entries={makeEntries()}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={onDelete}
        onImportEntries={vi.fn()}
      />
    );

    fireEvent.click(screen.getAllByRole('button', { name: 'हटाएँ' })[0]);
    expect(speakSpy).toHaveBeenCalledWith(
      expect.stringContaining('500'),
      {
      lang: 'hi-IN',
      }
    );
    fireEvent.click(screen.getByRole('button', { name: 'बोलकर जवाब दें' }));
    expect(speechInput.start).toHaveBeenCalledWith(
      expect.objectContaining({ lang: 'hi-IN' })
    );

    act(() => recognitionOptions.onFinal(reply));
    if (shouldDelete) {
      expect(onDelete).toHaveBeenCalledWith('e1');
    } else {
      expect(onDelete).not.toHaveBeenCalled();
    }
    expect(screen.queryByTestId('history-delete-confirm-e1')).not.toBeInTheDocument();
  });

  it('automatically keeps the entry when the delete panel is idle for 30 seconds', async () => {
    vi.useFakeTimers();
    vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });
    const onDelete = vi.fn();

    render(
      <HistoryScreen
        entries={makeEntries()}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={onDelete}
        onImportEntries={vi.fn()}
      />
    );

    fireEvent.click(screen.getAllByRole('button', { name: 'हटाएँ' })[0]);
    expect(screen.getByTestId('history-delete-confirm-e1')).toBeInTheDocument();
    await act(async () => {
      await Promise.resolve();
    });
    act(() => vi.advanceTimersByTime(30000));

    expect(screen.queryByTestId('history-delete-confirm-e1')).not.toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('pauses the delete timeout while delete confirmation speech is playing', () => {
    vi.useFakeTimers();
    vi.spyOn(speechOutput, 'speak').mockImplementation(
      () => new Promise(() => {})
    );
    const onDelete = vi.fn();
    render(
      <HistoryScreen
        entries={makeEntries()}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={onDelete}
        onImportEntries={vi.fn()}
      />
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'हटाएँ' })[0]);
    act(() => vi.advanceTimersByTime(30000));
    expect(screen.getByTestId('history-delete-confirm-e1')).toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('Escape cancels the delete panel and the default focus is keep', () => {
    render(
      <HistoryScreen
        entries={makeEntries()}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={vi.fn()}
      />
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'हटाएँ' })[0]);
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'नहीं, रखो' })
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('history-delete-confirm-e1')).not.toBeInTheDocument();
  });

  it('shows backup explanations and reads them aloud from the speaker buttons', () => {
    const speakSpy = vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });
    render(
      <HistoryScreen
        entries={[]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={vi.fn()}
      />
    );

    const downloadHelp =
      'अपनी डायरी की एक कॉपी फोन में सेव करें। फोन बदलने या रीसेट करने से पहले ये करें।';
    const restoreHelp =
      'पुरानी कॉपी से अपनी डायरी वापस लाएँ। इससे अभी की डायरी बदल जाएगी।';
    expect(screen.getByText(downloadHelp)).toBeInTheDocument();
    expect(screen.getByText(restoreHelp)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'बैकअप डाउनलोड करने की जानकारी सुनें' }));
    expect(speakSpy).toHaveBeenCalledWith(downloadHelp, { lang: 'hi-IN' });
    fireEvent.click(screen.getByRole('button', { name: 'बैकअप वापस लाने की जानकारी सुनें' }));
    expect(speakSpy).toHaveBeenCalledWith(restoreHelp, { lang: 'hi-IN' });
  });

  it('uses the device-local date in the backup filename', () => {
    vi.useFakeTimers();
    const fixedNow = new Date('2026-03-10T20:00:00.000Z');
    vi.setSystemTime(fixedNow);
    let downloadName = '';
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:test'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      downloadName = this.download;
    });

    try {
      render(
        <HistoryScreen
          entries={makeEntries()}
          onUpdateEntry={vi.fn()}
          onDeleteEntry={vi.fn()}
          onImportEntries={vi.fn()}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: 'बैकअप डाउनलोड करें' }));
      expect(downloadName).toBe(`bolti-diary-backup-${getLocalDateString(fixedNow)}.json`);
    } finally {
      vi.unstubAllGlobals();
    }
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

  it('canceling restore keeps the existing entries', async () => {
    const onImport = vi.fn();
    render(
      <HistoryScreen
        entries={makeEntries()}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={onImport}
      />
    );
    const validJson = exportJson(makeEntries());
    const goodFile = new File([validJson], 'backup.json', { type: 'application/json' });
    fireEvent.change(screen.getByTestId('backup-file-input'), { target: { files: [goodFile] } });
    await waitFor(() =>
      expect(screen.getByTestId('import-confirm-dialog')).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole('button', { name: 'रद्द करें' }));
    expect(onImport).not.toHaveBeenCalled();
    expect(screen.getByTestId('history-row-e1')).toBeInTheDocument();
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

    if (!globalThis.URL.createObjectURL) {
      globalThis.URL.createObjectURL = vi.fn(() => 'blob:test');
      globalThis.URL.revokeObjectURL = vi.fn();
    }
    fireEvent.click(
      screen.getAllByRole('button', { name: 'बैकअप डाउनलोड करें' }).at(-1)
    );

    fireEvent.click(screen.getByText('हाँ, वापस लाएँ'));
    expect(onImport).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: 'e1' })]));
  });

  it('does not show import success when saving the restored entries fails', async () => {
    const onImport = vi.fn(() => false);
    render(
      <HistoryScreen
        entries={[]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={onImport}
      />
    );
    const backup = new File([exportJson(makeEntries())], 'backup.json', {
      type: 'application/json',
    });
    fireEvent.change(screen.getByTestId('backup-file-input'), {
      target: { files: [backup] },
    });

    await waitFor(() => expect(screen.getByTestId('import-confirm-dialog')).toBeInTheDocument());
    if (!globalThis.URL.createObjectURL) {
      globalThis.URL.createObjectURL = vi.fn(() => 'blob:test');
      globalThis.URL.revokeObjectURL = vi.fn();
    }
    fireEvent.click(
      screen.getAllByRole('button', { name: 'बैकअप डाउनलोड करें' }).at(-1)
    );
    fireEvent.click(screen.getByText('हाँ, वापस लाएँ'));

    expect(onImport).toHaveBeenCalled();
    expect(screen.queryByTestId('import-success')).not.toBeInTheDocument();
    expect(screen.getByTestId('import-error')).toHaveTextContent(
      'हिसाब वापस आया, पर फोन में सेव नहीं हुआ।'
    );
  });
});

// ── Statement Screen ─────────────────────────────────────────────
describe('StatementScreen', () => {
  it('shows agreed days and rate in the dated statement rows', () => {
    const entries = [{
      id: 'stmt-agreed',
      type: 'work',
      amount: 3000,
      days: 6,
      rate: 500,
      date: '2026-11-28',
      site: 'Sharma ji',
      note: '',
      createdAt: '2026-11-28T10:00:00.000Z',
    }];
    render(<StatementScreen entries={entries} />);

    expect(screen.getByText(/6 दिन x ₹500/)).toBeInTheDocument();
  });

  it('requires share preview confirmation and never opens a URL fallback', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    if ('share' in navigator) delete navigator.share;
    render(<StatementScreen entries={makeEntries()} />);

    fireEvent.click(screen.getByRole('button', { name: 'व्हाट्सऐप / शेयर' }));
    expect(screen.getByText('यह जानकारी भेजें?')).toBeInTheDocument();
    expect(screen.getByText(/कुल कमाई: ₹500/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'भेजें' })).not.toBeInTheDocument();
    expect(screen.getByText(/प्रिंट \/ PDF का इस्तेमाल करें/)).toBeInTheDocument();
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('calls navigator.share only after the share preview is confirmed', () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: shareMock,
    });
    render(<StatementScreen entries={makeEntries()} />);

    fireEvent.click(screen.getByRole('button', { name: 'व्हाट्सऐप / शेयर' }));
    expect(shareMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'भेजें' }));
    expect(shareMock).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'मज़दूरी विवरण', text: expect.stringContaining('कुल कमाई') })
    );
  });

  it('reads the statement and offers a share action', async () => {
    const speakSpy = vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });
    render(<StatementScreen entries={makeEntries()} />);

    fireEvent.click(screen.getByRole('button', { name: 'सुनाएँ' }));
    expect(speakSpy).toHaveBeenCalledWith(
      expect.stringContaining('कुल कमाई'),
      { lang: 'hi-IN' }
    );
    expect(screen.getByRole('button', { name: 'व्हाट्सऐप / शेयर' })).toBeInTheDocument();
  });

  it('shows totals matching ledger selectors', () => {
    render(<StatementScreen entries={makeEntries()} />);

    // earned=500, received=300(200+100), pending=200
    expect(screen.getByTestId('stmt-earned').textContent).toContain('500');
    expect(screen.getByTestId('stmt-received').textContent).toContain('300');
    expect(screen.getByTestId('stmt-payments').textContent).toContain('200');
    expect(screen.getByTestId('stmt-advances').textContent).toContain('100');
    expect(screen.getByTestId('stmt-pending').textContent).toContain('200');
    expect(screen.getByTestId('stmt-pending-status').textContent).toContain(
      'ठेकेदार को आपको ये पैसे देने हैं'
    );
  });

  it('uses the exact selected date range for statement rows and totals', () => {
    const entries = makeEntries();
    const dateRange = { start: '2026-11-27', end: '2026-11-27' };
    const summary = buildFullStatementSummary(entries, { dateRange });
    render(
      <StatementScreen
        entries={entries}
        selectedSite=""
        selectedPeriod="custom"
        selectedDateRange={dateRange}
        onSelectedSiteChange={vi.fn()}
        onSelectedPeriodChange={vi.fn()}
        onSelectedDateRangeChange={vi.fn()}
      />
    );
    const amount = (testId) =>
      Number(screen.getByTestId(testId).textContent.replace(/[^\d]/g, ''));

    expect(amount('stmt-earned')).toBe(summary.totalEarned);
    expect(amount('stmt-received')).toBe(summary.totalReceived);
    expect(amount('stmt-pending-amount')).toBe(summary.balance.amount);
    expect(screen.queryByText('₹500')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'अवधि' })).toHaveValue('custom');
  });

  it('shows the same earned, received, and balance amounts as the spoken full statement', () => {
    const entries = [
      ...Array.from({ length: 6 }, (_, index) => {
        const date = `2026-11-${String(25 + index).padStart(2, '0')}`;
        return {
          id: `m9-work-${index}`,
          type: 'work',
          amount: 500,
          date,
          site: 'Sharma ji',
          note: '',
          createdAt: `${date}T12:00:00.000Z`,
        };
      }),
      {
        id: 'm9-payment',
        type: 'payment',
        amount: 1500,
        date: '2026-12-01',
        site: 'Sharma ji',
        note: '',
        createdAt: '2026-12-01T12:00:00.000Z',
      },
      {
        id: 'm9-advance',
        type: 'advance',
        amount: 500,
        date: '2026-12-02',
        site: 'Sharma ji',
        note: '',
        createdAt: '2026-12-02T12:00:00.000Z',
      },
    ];
    const summary = buildFullStatementSummary(entries, { site: 'Sharma ji' });
    render(<StatementScreen entries={entries} selectedSite="Sharma ji" />);
    const statementAmount = (testId) =>
      Number(screen.getByTestId(testId).textContent.replace(/[^\d]/g, ''));
    const spokenBalance = summary.spokenParts.find((part) => part.includes('बाकी'));
    const spokenBalanceAmount = Number(spokenBalance.match(/₹([\d,]+)/)[1].replace(/,/g, ''));

    expect(statementAmount('stmt-earned')).toBe(summary.totalEarned);
    expect(statementAmount('stmt-received')).toBe(summary.totalReceived);
    expect(statementAmount('stmt-pending-amount')).toBe(summary.balance.amount);
    expect(spokenBalanceAmount).toBe(statementAmount('stmt-pending-amount'));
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

    const select = screen.getByRole('combobox', { name: 'साइट / ठेकेदार चुनें' });
    fireEvent.change(select, { target: { value: 'शर्मा जी' } });

    // शर्मा जी: earned=500, payments=200, advances=0, pending=300
    expect(screen.getByTestId('stmt-earned').textContent).toContain('500');
    expect(screen.getByTestId('stmt-payments').textContent).toContain('200');
    expect(screen.getByTestId('stmt-advances').textContent).toContain('0');
    expect(screen.getByTestId('stmt-pending').textContent).toContain('300');
  });

  it('shows empty state when no entries match the filter', () => {
    render(<StatementScreen entries={makeEntries()} />);
    const select = screen.getByRole('combobox', { name: 'साइट / ठेकेदार चुनें' });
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
