import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import {
  LegalMatter,
  Advocate,
  Client,
  TaskItem,
} from '../../types';
import { loadVisibleStaffRoster } from '../../utils/staffStorage';
import { isMatterVisibleToUser, canUserViewAll } from '../../utils/visibilityRules';
import { MattersTable } from '../MattersTable';
import { CaseLifecycleChart } from '../CaseLifecycleChart';
import { WorkloadChart } from '../WorkloadChart';
import { MattersExportPdfModal } from '../MattersExportPdfModal';
import { EditMatterModal } from '../EditMatterModal';

interface MattersViewProps {
  matters: LegalMatter[];
  clients?: Client[];
  tasks?: TaskItem[];
  onSelectMatter: (matter: LegalMatter) => void;
  onOpenNewMatter?: () => void;
  onUpdateMatter?: (updatedMatter: LegalMatter) => void;
  onUpdateMatterTags?: (matterId: string, tags: string[]) => void;
  currentAdvocate?: Advocate;
  isManagingAdvocate?: boolean;
  allAdvocates?: Advocate[];
  onDeleteMatter?: (matterId: string) => void;
  cloudSyncNotice?: string | null;
  onOpenHealthCheck?: () => void;
  onReconnectSession?: () => void;
}

export const MattersView: React.FC<MattersViewProps> = ({
  matters,
  clients = [],
  tasks = [],
  onSelectMatter,
  onOpenNewMatter,
  onUpdateMatter,
  onUpdateMatterTags,
  currentAdvocate,
  isManagingAdvocate = true,
  allAdvocates = loadVisibleStaffRoster(),
  onDeleteMatter,
  cloudSyncNotice,
  onOpenHealthCheck,
  onReconnectSession,
}) => {
  const [mattersSubView, setMattersSubView] = useState<'all' | 'archived' | 'analytics'>('all');
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [matterToEdit, setMatterToEdit] = useState<LegalMatter | null>(null);

  // Sanitize matters to exclude exact legacy dummy test record
  const sanitizedMatters = matters.filter(
    (m) => m && m.id !== 'mat-dummy-735' && m.referenceNumber !== 'MAA/CIV/2026/735'
  );

  // Scoped matters based on advocate permissions
  const activeMatters = sanitizedMatters.filter((m) => m.status !== 'Archived');
  const archivedMatters = sanitizedMatters.filter((m) => m.status === 'Archived');

  const effectiveCanViewAll = isManagingAdvocate || canUserViewAll(currentAdvocate);
  const userActiveMatters = effectiveCanViewAll
    ? activeMatters
    : activeMatters.filter((m) => isMatterVisibleToUser(m, currentAdvocate, tasks));
  const userArchivedMatters = effectiveCanViewAll
    ? archivedMatters
    : archivedMatters.filter((m) => isMatterVisibleToUser(m, currentAdvocate, tasks));

  return (
    <div className="space-y-6">
      {/* Matters Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-slate-900">
            Matters
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Active files, commercial transactions and registry filings across firm workspace.
          </p>
        </div>

        {/* Header Actions: Only Export PDF and New matter */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setIsExportModalOpen(true)}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
          >
            Export PDF
          </button>
          {onOpenNewMatter && (
            <button
              type="button"
              onClick={onOpenNewMatter}
              className="rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-slate-800 transition cursor-pointer"
            >
              New matter
            </button>
          )}
        </div>
      </div>

      {/* Real Tabs Strip under Header */}
      <div className="border-b border-slate-200">
        <nav className="flex space-x-8" aria-label="Matters Tabs">
          <button
            type="button"
            onClick={() => setMattersSubView('all')}
            className={`pb-2.5 text-xs font-medium transition cursor-pointer relative flex items-center gap-1.5 ${
              mattersSubView === 'all'
                ? 'font-semibold text-slate-900 border-b-2 border-amber-500'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <span>Active matters</span>
            <span
              className={`text-[12px] font-bold ${
                mattersSubView === 'all' ? 'text-sky-600' : 'text-sky-500'
              }`}
            >
              {userActiveMatters.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMattersSubView('archived')}
            className={`pb-2.5 text-xs font-medium transition cursor-pointer relative flex items-center gap-1.5 ${
              mattersSubView === 'archived'
                ? 'font-semibold text-slate-900 border-b-2 border-amber-500'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <span>Archived register</span>
            <span
              className={`text-[12px] font-bold ${
                mattersSubView === 'archived' ? 'text-sky-600' : 'text-slate-400'
              }`}
            >
              {userArchivedMatters.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMattersSubView('analytics')}
            className={`pb-2.5 text-xs font-medium transition cursor-pointer relative ${
              mattersSubView === 'analytics'
                ? 'font-semibold text-slate-900 border-b-2 border-amber-500'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Analytics
          </button>
        </nav>
      </div>

      {/* Cloud Diagnostic Notice when matters list is blocked/empty */}
      {userActiveMatters.length === 0 && cloudSyncNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="flex-1 space-y-2">
              <p className="font-semibold">Matters cloud synchronization notice</p>
              <p className="text-[11px] text-amber-900 leading-relaxed">{cloudSyncNotice}</p>
              <div className="flex flex-wrap items-center gap-2">
                {onOpenHealthCheck && (
                  <button
                    type="button"
                    onClick={onOpenHealthCheck}
                    className="rounded-lg bg-amber-800 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-900 cursor-pointer"
                  >
                    Open Database Health Check
                  </button>
                )}
                {onReconnectSession && (
                  <button
                    type="button"
                    onClick={onReconnectSession}
                    className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    Reconnect Session
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-view Content */}
      {mattersSubView === 'all' && (
        <MattersTable
          matters={activeMatters}
          tasks={tasks}
          onSelectMatter={onSelectMatter}
          onOpenNewMatter={onOpenNewMatter}
          onUpdateMatterTags={onUpdateMatterTags}
          onEditMatter={(m) => setMatterToEdit(m)}
          currentAdvocate={currentAdvocate}
          isManagingAdvocate={isManagingAdvocate}
          allAdvocates={allAdvocates}
          onTriggerExport={() => setIsExportModalOpen(true)}
          onDeleteMatter={onDeleteMatter}
        />
      )}

      {mattersSubView === 'archived' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <MattersTable
            matters={archivedMatters}
            tasks={tasks}
            onSelectMatter={onSelectMatter}
            onOpenNewMatter={onOpenNewMatter}
            onUpdateMatterTags={onUpdateMatterTags}
            onEditMatter={(m) => setMatterToEdit(m)}
            currentAdvocate={currentAdvocate}
            isManagingAdvocate={isManagingAdvocate}
            allAdvocates={allAdvocates}
            isArchivedView
            onTriggerExport={() => setIsExportModalOpen(true)}
            onDeleteMatter={onDeleteMatter}
          />
        </div>
      )}

      {mattersSubView === 'analytics' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          <CaseLifecycleChart />
          <WorkloadChart advocates={allAdvocates} />
          <MattersTable
            matters={activeMatters}
            tasks={tasks}
            onSelectMatter={onSelectMatter}
            onOpenNewMatter={onOpenNewMatter}
            onUpdateMatterTags={onUpdateMatterTags}
            onEditMatter={(m) => setMatterToEdit(m)}
            currentAdvocate={currentAdvocate}
            isManagingAdvocate={isManagingAdvocate}
            allAdvocates={allAdvocates}
            onTriggerExport={() => setIsExportModalOpen(true)}
            onDeleteMatter={onDeleteMatter}
          />
        </div>
      )}

      {/* Export PDF Modal */}
      <MattersExportPdfModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        matters={mattersSubView === 'archived' ? archivedMatters : activeMatters}
        currentAdvocate={currentAdvocate}
        isManagingAdvocate={isManagingAdvocate}
      />

      {/* Edit Matter Modal */}
      <EditMatterModal
        isOpen={Boolean(matterToEdit)}
        matter={matterToEdit}
        onClose={() => setMatterToEdit(null)}
        onSaveMatter={(updated) => {
          onUpdateMatter?.(updated);
          setMatterToEdit(null);
        }}
        clients={clients}
        advocates={allAdvocates}
        currentAdvocate={currentAdvocate}
        isManagingAdvocate={isManagingAdvocate}
      />
    </div>
  );
};
