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
    <section aria-labelledby="presets-heading" className="dp-card p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id="presets-heading"
            className="text-[15px] font-medium tracking-[-0.01em] text-[#f2f2f2]"
          >
            Sound profiles & presets
          </h2>
          <p className="mt-1 text-[13px] text-[#949494]">
            Stored locally in this browser. Importing JSON merges profiles without writing to hardware.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="dp-btn dp-btn-secondary min-h-[40px]"
          >
            <Download className="h-4 w-4 text-[#949494]" aria-hidden="true" />
            Export JSON
          </button>

          <label className="dp-btn dp-btn-secondary min-h-[40px]">
            <Upload className="h-4 w-4 text-[#949494]" aria-hidden="true" />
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
      <div className="mt-5 flex flex-col gap-3 border-y border-white/10 py-4 sm:flex-row sm:items-center sm:justify-between">
        <form onSubmit={handleSaveSubmit} className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
          <input
            type="text"
            value={presetName}
            onChange={(event) => setPresetName(event.target.value)}
            placeholder="Preset name"
            disabled={controlsDisabled}
            aria-label="Preset name"
            className="h-11 w-full rounded-lg border border-white/12 bg-[#161616] px-3.5 text-sm text-[#f2f2f2] placeholder:text-[#787878] focus:border-[#a08672] focus:outline-none disabled:cursor-not-allowed disabled:opacity-45 sm:max-w-xs"
          />
          <button
            type="submit"
            disabled={controlsDisabled}
            className="dp-btn dp-btn-primary h-11 shrink-0"
          >
            <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
            Save Preset
          </button>
        </form>

        <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-[#d6d6d6] select-none">
          <input
            type="checkbox"
            checked={includeVolume}
            onChange={(event) => setIncludeVolume(event.target.checked)}
            className="h-4 w-4 rounded border-white/25 bg-[#161616] accent-[#a08672]"
          />
          <span>Include volume</span>
        </label>
      </div>

      {panelStatus && (
        <div
          role={panelStatus.kind === 'error' ? 'alert' : 'status'}
          className={`mt-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-[13px] ${
            panelStatus.kind === 'error'
              ? 'border-[#d47a7a]/40 bg-[#d47a7a]/10 text-[#f2c8c8]'
              : 'border-[#76b39d]/35 bg-[#76b39d]/10 text-[#c4e6d8]'
          }`}
        >
          <span>{panelStatus.message}</span>
          <button
            type="button"
            onClick={() => setPanelStatus(null)}
            aria-label="Dismiss status message"
            className="rounded-md p-1 text-current/70 transition hover:bg-white/10 hover:text-current"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Preset List */}
      {presets.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-white/12 bg-[#161616] px-4 py-8 text-center">
          <p className="text-sm font-medium text-[#d6d6d6]">No presets saved yet</p>
          <p className="mt-1 text-[13px] text-[#949494]">
            Connect your Dawn Pro to save your current DAC settings, or import a JSON preset file.
          </p>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {presets.map((preset) => {
            const isEditing = editingId === preset.id;
            return (
              <article
                key={preset.id}
                className="flex flex-col justify-between gap-3.5 rounded-xl border border-white/10 bg-[#161616] p-4 transition-colors duration-150 hover:border-white/20"
              >
                <div className="space-y-2">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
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
                        className="h-10 w-full rounded-lg border border-[#a08672] bg-[#111111] px-3 text-sm text-[#f2f2f2] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => commitRename(preset.id)}
                        aria-label="Save"
                        className="dp-btn min-h-[40px] border-[#76b39d]/40 bg-[#76b39d]/15 px-3 py-1.5 text-[13px] font-medium text-[#d4efe3] hover:bg-[#76b39d]/25"
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={cancelRename}
                        aria-label="Cancel rename"
                        className="dp-btn dp-btn-secondary min-h-[40px] px-2.5"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2.5">
                      <h3 className="min-w-0 break-words text-[15px] font-medium text-[#f2f2f2]">
                        {preset.name}
                      </h3>
                      <div className="flex shrink-0 items-center gap-1.5 font-mono text-[13px]">
                        <span className="rounded-md border border-[#a08672]/35 bg-[#a08672]/12 px-2 py-0.5 text-[#e5d6c8]">
                          Vol {preset.volume}
                        </span>
                        <span className="rounded-md border border-white/10 bg-[#111111] px-2 py-0.5 text-[#d6d6d6]">
                          {preset.gain} Gain
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[#949494]">
                    <span>{preset.filter}</span>
                    <span aria-hidden="true">·</span>
                    <span>LED: {preset.led}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    disabled={controlsDisabled}
                    onClick={() => void onApply(preset, includeVolume)}
                    className="dp-btn min-h-[38px] border-[#a08672]/45 bg-[#a08672]/15 px-3 py-1.5 text-[13px] font-semibold text-[#f2f2f2] hover:border-[#a08672] hover:bg-[#a08672]/25"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Apply
                  </button>
                  <button
                    type="button"
                    onClick={() => startRename(preset)}
                    className="dp-btn dp-btn-secondary min-h-[38px] px-3 py-1.5 text-[13px]"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(preset.id)}
                    className="dp-btn dp-btn-danger min-h-[38px] px-3 py-1.5 text-[13px]"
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
