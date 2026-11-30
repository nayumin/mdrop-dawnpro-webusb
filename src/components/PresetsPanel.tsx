import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BookmarkPlus,
  Check,
  Download,
  Pencil,
  Play,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ImportResult, Preset } from '../storage/presets';

export interface PresetsPanelProps {
  presets: Preset[];
  connected: boolean;
  isBusy: boolean;
  onSaveCurrent: (name: string) => boolean | void;
  onApply: (preset: Preset, includeVolume: boolean) => void | Promise<void>;
  onRename: (id: string, name: string) => boolean | void;
  onDelete: (id: string) => boolean | void;
  onExport: () => string;
  onImport: (rawJson: string) => ImportResult;
}

type PanelStatus =
  | { kind: 'success'; message: string }
  | { kind: 'error'; message: string }
  | null;

async function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return await file.text();
  }
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read selected file.'));
    reader.readAsText(file);
  });
}

export function PresetsPanel({
  presets,
  connected,
  isBusy,
  onSaveCurrent,
  onApply,
  onRename,
  onDelete,
  onExport,
  onImport,
}: PresetsPanelProps) {
  const [presetName, setPresetName] = useState('');
  const [includeVolume, setIncludeVolume] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [panelStatus, setPanelStatus] = useState<PanelStatus>(null);

  const controlsDisabled = !connected || isBusy;

  const handleSaveSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (controlsDisabled) {
      return;
    }
    const saved = onSaveCurrent(presetName);
    if (saved === false) {
      setPanelStatus({ kind: 'error', message: 'Failed to save preset to browser storage.' });
      return;
    }
    setPanelStatus((current) => (current?.kind === 'error' ? null : current));
    setPresetName('');
  };

  const handleExport = () => {
    const json = onExport();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'dawnpro-presets.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    let rawJson: string;
    try {
      rawJson = await readFileText(file);
    } catch {
      setPanelStatus({ kind: 'error', message: 'Failed to read the selected JSON file.' });
      return;
    }

    const result = onImport(rawJson);
    if (result.ok) {
      setPanelStatus({ kind: 'success', message: result.message });
    } else {
      setPanelStatus({ kind: 'error', message: result.error });
    }
  };

  const startRename = (preset: Preset) => {
    setEditingId(preset.id);
    setEditingName(preset.name);
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditingName('');
  };

  const commitRename = (id: string) => {
    if (editingName.trim()) {
      const renamed = onRename(id, editingName);
      if (renamed === false) {
        setPanelStatus({
          kind: 'error',
          message: 'Failed to save renamed preset to browser storage.',
        });
        return;
      }
      setPanelStatus((current) => (current?.kind === 'error' ? null : current));
    }
    setEditingId(null);
    setEditingName('');
  };

  const handleDelete = (id: string) => {
    const deleted = onDelete(id);
    if (deleted === false) {
      setPanelStatus({
        kind: 'error',
        message: 'Failed to update presets in browser storage.',
      });
      return;
    }
    setPanelStatus((current) => (current?.kind === 'error' ? null : current));
  };

  return (
    <section aria-labelledby="presets-heading" className="dp-panel flex h-full flex-col p-5 sm:p-6">
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-start sm:justify-between lg:flex-col xl:flex-row">
        <div>
          <h2
            id="presets-heading"
            className="text-xl font-medium tracking-[-0.025em] text-ink"
          >
            Sound profiles &amp; presets
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            Stored locally in this browser. Importing JSON merges profiles without writing to hardware.
          </p>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
          <button
            type="button"
            onClick={handleExport}
            className="dp-btn dp-btn-secondary px-3 text-[13px]"
          >
            <Download className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            Export JSON
          </button>

          <label className="dp-btn dp-btn-secondary px-3 text-[13px] focus-within:outline-2 focus-within:outline-accent focus-within:outline-offset-2">
            <Upload className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            <span>Import JSON</span>
            <input
              type="file"
              accept=".json,application/json"
              aria-label="Import JSON"
              onChange={(event) => void handleImportFile(event)}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {/* Save Current Settings Bar */}
      <div className="mt-4 flex flex-col gap-3 border-y border-line py-4">
        <form onSubmit={handleSaveSubmit} className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <input
            type="text"
            value={presetName}
            onChange={(event) => setPresetName(event.target.value)}
            placeholder="Preset name"
            disabled={controlsDisabled}
            aria-label="Preset name"
            className="h-11 min-h-[44px] w-full min-w-0 border border-line-strong bg-ground px-3.5 text-sm text-ink placeholder:text-muted focus:border-accent disabled:cursor-not-allowed disabled:opacity-40 sm:flex-1"
          />
          <button
            type="submit"
            disabled={controlsDisabled}
            className="dp-btn dp-btn-primary h-11 shrink-0 px-4"
          >
            <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
            Save Preset
          </button>
        </form>

        <label className="inline-flex min-h-[44px] w-fit cursor-pointer items-center gap-2.5 text-sm text-ink-secondary select-none">
          <input
            type="checkbox"
            checked={includeVolume}
            onChange={(event) => setIncludeVolume(event.target.checked)}
            className="h-4 w-4 border border-line-strong bg-ground accent-accent"
          />
          <span>Include volume</span>
        </label>
      </div>

      {panelStatus && (
        <div
          role={panelStatus.kind === 'error' ? 'alert' : 'status'}
          className={`mt-4 flex items-center justify-between gap-3 border px-4 py-2.5 text-[13px] ${
            panelStatus.kind === 'error'
              ? 'border-danger bg-ground text-danger-ink'
              : 'border-ok bg-ground text-ok-ink'
          }`}
        >
          <span>{panelStatus.message}</span>
          <button
            type="button"
            onClick={() => setPanelStatus(null)}
            aria-label="Dismiss status message"
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center text-current/80 transition hover:text-current"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Preset List */}
      {presets.length === 0 ? (
        <div className="mt-4 py-8 text-center">
          <p className="text-sm font-medium text-ink">No presets saved yet</p>
          <p className="mt-1 text-[13px] text-muted">
            Connect your Dawn Pro to save your current DAC settings, or import a JSON preset file.
          </p>
        </div>
      ) : (
        <div className="dp-scroll mt-2 divide-y divide-line pr-1 lg:max-h-[420px] lg:overflow-y-auto">
          {presets.map((preset) => {
            const isEditing = editingId === preset.id;
            return (
              <article key={preset.id} className="flex flex-col gap-3 py-4 last:pb-0">
                <div className="min-w-0 space-y-1.5">
                  {isEditing ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        autoFocus
                        value={editingName}
                        onChange={(event) => setEditingName(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            commitRename(preset.id);
                          } else if (event.key === 'Escape') {
                            event.preventDefault();
                            cancelRename();
                          }
                        }}
                        aria-label="New preset name"
                        className="h-11 w-full border border-accent bg-ground px-3 text-sm text-ink sm:flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => commitRename(preset.id)}
                        aria-label="Save"
                        className="dp-btn dp-btn-primary px-3 text-[13px]"
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={cancelRename}
                        aria-label="Cancel rename"
                        className="dp-btn dp-btn-secondary min-w-[44px] px-2.5"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="min-w-0 break-words text-[15px] font-medium text-ink">
                        {preset.name}
                      </h3>
                      <div className="flex shrink-0 items-center gap-1.5 font-mono text-xs">
                        <span className="border border-line bg-ground px-2 py-0.5 text-accent">
                          Vol {preset.volume}
                        </span>
                        <span className="border border-line bg-ground px-2 py-0.5 text-ink-secondary">
                          {preset.gain} Gain
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-muted">
                    <span>{preset.filter}</span>
                    <span aria-hidden="true">·</span>
                    <span>LED: {preset.led}</span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={controlsDisabled}
                    onClick={() => void onApply(preset, includeVolume)}
                    className="dp-btn dp-btn-primary gap-1.5 px-2.5 text-[13px]"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Apply
                  </button>
                  <button
                    type="button"
                    onClick={() => startRename(preset)}
                    className="dp-btn dp-btn-secondary gap-1.5 px-2.5 text-[13px]"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(preset.id)}
                    className="dp-btn dp-btn-danger gap-1.5 px-2.5 text-[13px]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
