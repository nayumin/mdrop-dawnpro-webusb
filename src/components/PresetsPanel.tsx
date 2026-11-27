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
    <section
      aria-labelledby="presets-heading"
      className="rounded-2xl border border-white/10 bg-[#131720] p-5 shadow-[0_12px_40px_rgba(0,0,0,0.45)] sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id="presets-heading"
            className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-300"
          >
            Sound Profiles & Presets
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Stored locally in this browser. Importing JSON merges profiles without writing to hardware.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0d1017] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-white/20 hover:bg-[#171d29]"
          >
            <Download className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            Export JSON
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#0d1017] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-white/20 hover:bg-[#171d29]">
            <Upload className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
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

      {/* Save Current Settings Form & Apply Volume Toggle */}
      <div className="mt-4 flex flex-col gap-3 rounded-xl border border-white/10 bg-[#0d1017] p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <form onSubmit={handleSaveSubmit} className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="text"
            value={presetName}
            onChange={(event) => setPresetName(event.target.value)}
            placeholder="Preset name"
            disabled={controlsDisabled}
            aria-label="Preset name"
            className="w-full rounded-xl border border-white/10 bg-[#131720] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 sm:max-w-xs"
          />
          <button
            type="submit"
            disabled={controlsDisabled}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-100 transition hover:border-cyan-300/60 hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Save Preset
          </button>
        </form>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300 select-none">
          <input
            type="checkbox"
            checked={includeVolume}
            onChange={(event) => setIncludeVolume(event.target.checked)}
            className="h-4 w-4 rounded border-white/20 bg-[#131720] accent-cyan-400"
          />
          <span>Include volume</span>
        </label>
      </div>

      {panelStatus && (
        <div
          role={panelStatus.kind === 'error' ? 'alert' : 'status'}
          className={`mt-3 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
            panelStatus.kind === 'error'
              ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          <span>{panelStatus.message}</span>
          <button
            type="button"
            onClick={() => setPanelStatus(null)}
            aria-label="Dismiss status message"
            className="rounded-md p-1 text-current/70 transition hover:bg-white/10 hover:text-current"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Preset List */}
      {presets.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-white/10 bg-[#0b0d12]/60 px-4 py-8 text-center">
          <p className="text-sm font-medium text-slate-300">No presets saved yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Connect your Dawn Pro to save your current DAC settings, or import a JSON preset file.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {presets.map((preset) => {
            const isEditing = editingId === preset.id;
            return (
              <article
                key={preset.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-[#0d1017] p-4 transition hover:border-white/20"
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
                        className="w-full rounded-lg border border-cyan-400/40 bg-[#131720] px-2.5 py-1.5 text-sm text-slate-100 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => commitRename(preset.id)}
                        aria-label="Save"
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={cancelRename}
                        aria-label="Cancel rename"
                        className="rounded-lg border border-white/10 bg-[#131720] p-1.5 text-slate-400 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="min-w-0 break-words text-sm font-semibold text-slate-100">
                        {preset.name}
                      </h3>
                      <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px]">
                        <span className="rounded-md border border-cyan-400/25 bg-cyan-500/10 px-2 py-0.5 text-cyan-200">
                          Vol {preset.volume}
                        </span>
                        <span className="rounded-md border border-white/10 bg-[#131720] px-2 py-0.5 text-slate-300">
                          {preset.gain} Gain
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    <span>{preset.filter}</span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span>LED: {preset.led}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/5 pt-2.5">
                  <button
                    type="button"
                    disabled={controlsDisabled}
                    onClick={() => void onApply(preset, includeVolume)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition hover:border-cyan-300/60 hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    Apply
                  </button>
                  <button
                    type="button"
                    onClick={() => startRename(preset)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#131720] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:text-white"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(preset.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/20 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 transition hover:border-rose-400/40 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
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
