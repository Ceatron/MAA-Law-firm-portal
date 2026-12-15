import React, { useState } from 'react';
import {
  Building2,
  User,
  Search,
  Plus,
  Mail,
  Phone,
  MapPin,
  ShieldCheck,
  FileText,
  X,
  CheckCircle2,
  UserCheck,
  Building,
  Briefcase,
  IdCard,
  Pencil,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import { loadVisibleStaffRoster } from '../../utils/staffStorage';
import { canUserAssignAndAddMatters } from '../../utils/visibilityRules';
import { Advocate, Client, LegalMatter } from '../../types';
import { DraggableModal } from '../common/DraggableModal';
import { EditClientModal } from '../EditClientModal';

interface ClientsViewProps {
  clients?: Client[];
  onUpdateClients?: (clients: Client[]) => void;
  matters?: LegalMatter[];
  onOpenNewMatter?: () => void;
  currentAdvocate?: Advocate;
}

export const ClientsView: React.FC<ClientsViewProps> = ({
  clients: propClients,
  onUpdateClients,
  matters = [],
  onOpenNewMatter,
  currentAdvocate,
}) => {
  const [internalClients, setInternalClients] = useState<Client[]>([]);
  const staffList = loadVisibleStaffRoster();
  const clients = propClients !== undefined ? propClients : internalClients;
  const canDeleteClient = !currentAdvocate || canUserAssignAndAddMatters(currentAdvocate);

  const updateClientsList = (newClients: Client[]) => {
    if (onUpdateClients) {
      onUpdateClients(newClients);
    } else {
      setInternalClients(newClients);
    }
  };

  const [search, setSearch] = useState('');
  const [clientTypeFilter, setClientTypeFilter] = useState<'All' | 'Individual' | 'Corporate'>('All');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Client Editing & Deleting State
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [clientToDelete, setClientToDelete] = useState<Client | null>(null);

  // Client Creation Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formType, setFormType] = useState<'Individual' | 'Corporate'>('Individual');

  // Form State - Individual
  const [indName, setIndName] = useState('');
  const [indIdNumber, setIndIdNumber] = useState('');
  const [indOccupation, setIndOccupation] = useState('');
  const [indEmail, setIndEmail] = useState('');
  const [indPhone, setIndPhone] = useState('');
  const [indCity, setIndCity] = useState('Nairobi (Kilimani)');
  const [indEmergencyContact, setIndEmergencyContact] = useState('');
  const [indAdvocate, setIndAdvocate] = useState('Adv. Costa Kimathi');

  // Form State - Corporate
  const [corpName, setCorpName] = useState('');
  const [corpRegNo, setCorpRegNo] = useState('');
  const [corpIndustry, setCorpIndustry] = useState('Financial Services & Banking');
  const [corpContactPerson, setCorpContactPerson] = useState('');
  const [corpEmail, setCorpEmail] = useState('');
  const [corpPhone, setCorpPhone] = useState('');
  const [corpCity, setCorpCity] = useState('Nairobi (Upper Hill)');
  const [corpLeadPartner, setCorpLeadPartner] = useState('Adv. Paul Ahago');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleOpenEditModal = (client: Client) => {
    setEditingClient(client);
    setIsEditModalOpen(true);
  };

  const handleSaveEditedClient = (updatedClient: Client) => {
    updateClientsList(clients.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
    showToast(`Client '${updatedClient.name}' updated successfully.`);
  };

  const handleConfirmDeleteClient = () => {
    if (!clientToDelete) return;
    const deletedName = clientToDelete.name;
    updateClientsList(clients.filter((c) => c.id !== clientToDelete.id));
    setClientToDelete(null);
    showToast(`Client '${deletedName}' deleted successfully.`);
  };

  const handleOpenModal = (type: 'Individual' | 'Corporate') => {
    setFormType(type);
    setIsModalOpen(true);
  };

  const handleIndividualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!indName) return;

    const newClient: Client = {
      id: `cli-${Date.now()}`,
      name: indName,
      type: 'Individual',
      industry: indOccupation || 'Private Individual',
      contactPerson: indEmergencyContact ? `Next of Kin: ${indEmergencyContact}` : indName,
      email: indEmail || 'client@muthoniahago.co.ke',
      phone: indPhone || '+254 700 000 000',
      city: indCity,
      activeMattersCount: 1,
      totalBilledKES: 1500000,
    };

    updateClientsList([newClient, ...clients]);
    setIsModalOpen(false);
    showToast(`Individual Client '${indName}' created successfully.`);
    // Reset individual fields
    setIndName('');
    setIndIdNumber('');
    setIndOccupation('');
    setIndEmail('');
    setIndPhone('');
    setIndEmergencyContact('');
  };

  const handleCorporateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!corpName) return;

    const newClient: Client = {
      id: `cli-${Date.now()}`,
      name: corpName,
      type: 'Corporate',
      industry: corpIndustry,
      contactPerson: corpContactPerson || 'Legal Director',
      email: corpEmail || 'legal@corporate.co.ke',
      phone: corpPhone || '+254 20 000 0000',
      city: corpCity,
      activeMattersCount: 1,
      totalBilledKES: 5000000,
    };

    updateClientsList([newClient, ...clients]);
    setIsModalOpen(false);
    showToast(`Corporate Client '${corpName}' registered successfully.`);
    // Reset corporate fields
    setCorpName('');
    setCorpRegNo('');
    setCorpContactPerson('');
    setCorpEmail('');
    setCorpPhone('');
  };

  const filteredClients = clients.filter((c) => {
    const q = search.toLowerCase();
    const matchesSearch =
      (c.name || '').toLowerCase().includes(q) ||
      (c.industry || '').toLowerCase().includes(q) ||
      (c.city || '').toLowerCase().includes(q) ||
      (c.contactPerson && c.contactPerson.toLowerCase().includes(q));

    const matchesType =
      clientTypeFilter === 'All' ||
      (clientTypeFilter === 'Individual' && c.type === 'Individual') ||
      (clientTypeFilter === 'Corporate' && c.type === 'Corporate');

    return matchesSearch && matchesType;
  });

  return (
    <div className="space-y-6">
      {/* Title Header with Separate Creation Forms Buttons */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[#e2dfd5] pb-5">
        <div>
          <h2 className="font-serif-title text-2xl font-bold text-[#1a1d20]">
            Clients
          </h2>
          <p className="mt-1 text-xs text-stone-600">
            Client records, individual KYC forms, and corporate retainers
          </p>
        </div>

        <div className="flex items-center space-x-2">
          {/* Create Individual Client Form Button */}
          <button
            onClick={() => handleOpenModal('Individual')}
            className="flex items-center space-x-1.5 rounded-md bg-stone-900 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-stone-800 transition-colors cursor-pointer"
          >
            <User className="h-4 w-4 text-[#f3ad82]" />
            <span>+ Individual Client Form</span>
          </button>

          {/* Create Corporate Client Form Button */}
          <button
            onClick={() => handleOpenModal('Corporate')}
            className="flex items-center space-x-1.5 rounded-md bg-[#0B63E5] px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-[#0256D0] transition-colors cursor-pointer"
          >
            <Building2 className="h-4 w-4" />
            <span>+ Corporate Client Form</span>
          </button>
        </div>
      </div>

      {/* Toast Banner */}
      {toastMessage && (
        <div className="rounded-md bg-emerald-50 border border-emerald-300 p-3 text-xs font-bold text-emerald-900 flex items-center space-x-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative max-w-md flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
          <input
            type="text"
            placeholder="Search by client name, KRA PIN, industry, HQ location..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-md border border-[#dcd8c9] bg-white pl-9 pr-3 py-2 text-xs text-stone-800 placeholder-stone-400 focus:border-[#0B63E5] focus:outline-none"
          />
        </div>

        {/* Client Category Filter Tabs */}
        <div className="flex items-center space-x-1 bg-stone-200/60 p-1 rounded-lg text-xs font-bold">
          {(['All', 'Individual', 'Corporate'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setClientTypeFilter(tab)}
              className={`px-3 py-1.5 rounded-md transition-all cursor-pointer ${
                clientTypeFilter === tab
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {tab === 'All' ? 'All Clients' : tab === 'Individual' ? 'Individual Clients' : 'Corporate Entities'}
            </button>
          ))}
        </div>
      </div>

      {/* Client List / Table Display */}
      {filteredClients.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white p-12 text-center shadow-2xs">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#ebf5fc] text-[#0070ba] mb-3">
            <UserCheck className="h-7 w-7 text-[#0070ba]" />
          </div>
          <h3 className="text-base font-bold text-stone-900 font-serif">
            {clients.length === 0 ? 'No Clients in Portal' : 'No Matching Clients Found'}
          </h3>
          <p className="mt-1 text-xs text-stone-500 max-w-md mx-auto">
            {clients.length === 0
              ? 'Onboard new private individuals or corporate entities'
              : 'No clients match your selected category or search filters. Try adjusting your search query.'}
          </p>
          {clients.length === 0 ? (
            <div className="mt-5 flex items-center justify-center space-x-3">
              <button
                onClick={() => handleOpenModal('Individual')}
                className="flex items-center space-x-2 rounded-md bg-stone-900 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-stone-800 transition-colors cursor-pointer"
              >
                <User className="h-4 w-4 text-[#f3ad82]" />
                <span>Onboard Individual Client</span>
              </button>
              <button
                onClick={() => handleOpenModal('Corporate')}
                className="flex items-center space-x-2 rounded-md bg-[#0070ba] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#005ea6] transition-colors cursor-pointer"
              >
                <Building2 className="h-4 w-4" />
                <span>Onboard Corporate Entity</span>
              </button>
            </div>
          ) : (
            <button
              onClick={() => {
                setSearch('');
                setClientTypeFilter('All');
              }}
              className="mt-4 text-xs font-semibold text-[#0070ba] hover:underline cursor-pointer"
            >
              Clear Active Filters
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-[#e2dfd5] bg-white shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e2dfd5] bg-[#f8f6f0] text-[11px] font-bold text-stone-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Client / Organization</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Contact Person</th>
                  <th className="py-3 px-4">Location / Contact</th>
                  <th className="py-3 px-4 text-center">Active Matters</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 text-xs">
                {filteredClients.map((client) => {
                  const isIndividual = client.type === 'Individual';
                  const clientMatters = matters.filter(
                    (m) =>
                      m.clientId === client.id ||
                      (m.clientName || '').toLowerCase() === (client.name || '').toLowerCase()
                  );
                  const activeCasesCount = clientMatters.length > 0 ? clientMatters.length : client.activeMattersCount;

                  return (
                    <tr
                      key={client.id}
                      className="hover:bg-amber-50/40 transition-colors group"
                    >
                      {/* Client Name */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center space-x-3">
                          <div
                            className={`flex h-8 w-8 items-center justify-center rounded-lg font-bold text-xs border shrink-0 ${
                              isIndividual
                                ? 'bg-amber-100 text-amber-900 border-amber-300'
                                : 'bg-[#EFF6FF] text-[#0B63E5] border-[#0B63E5]/20'
                            }`}
                          >
                            {isIndividual ? <User className="h-4 w-4" /> : <Building2 className="h-4 w-4" />}
                          </div>
                          <div>
                            <p className="font-semibold text-stone-900 text-[13px] group-hover:text-[#0B63E5] transition-colors">
                              {client.name}
                            </p>
                            <p className="text-[11px] text-stone-500 font-normal">
                              {client.industry || (isIndividual ? 'Private Individual' : 'Corporate Client')}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Category Badge */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${
                            isIndividual
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-blue-50 text-blue-800 border-blue-200'
                          }`}
                        >
                          {client.type}
                        </span>
                      </td>

                      {/* Contact Person */}
                      <td className="py-3.5 px-4 text-stone-700 whitespace-nowrap">
                        <span className="font-medium">{client.contactPerson || client.name}</span>
                      </td>

                      {/* Location / Email / Phone */}
                      <td className="py-3.5 px-4 text-stone-600">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1 text-[11px] text-stone-700">
                            <MapPin className="h-3 w-3 text-stone-400 shrink-0" />
                            <span>{client.city}</span>
                          </div>
                          <div className="flex items-center gap-1 text-[11px] text-stone-500">
                            <Mail className="h-3 w-3 text-stone-400 shrink-0" />
                            <span className="truncate max-w-[150px]">{client.email}</span>
                          </div>
                        </div>
                      </td>

                      {/* Active Matters */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span className="inline-flex items-center justify-center font-mono font-bold px-2 py-0.5 rounded-full bg-stone-100 text-stone-800 text-[11px]">
                          {activeCasesCount} {activeCasesCount === 1 ? 'matter' : 'matters'}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            id={`edit-client-btn-${client.id}`}
                            onClick={() => handleOpenEditModal(client)}
                            className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-50 hover:text-[#0B2840] hover:border-stone-400 transition-colors cursor-pointer shadow-2xs"
                            title="Edit client profile"
                          >
                            <Pencil className="h-3 w-3 text-stone-500" />
                            <span>Edit</span>
                          </button>

                          {canDeleteClient && (
                            <button
                              type="button"
                              id={`delete-client-btn-${client.id}`}
                              onClick={() => setClientToDelete(client)}
                              className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer shadow-2xs"
                              title="Delete client record"
                            >
                              <Trash2 className="h-3 w-3 text-rose-600" />
                              <span>Delete</span>
                            </button>
                          )}

                          {onOpenNewMatter && (
                            <button
                              type="button"
                              onClick={onOpenNewMatter}
                              className="inline-flex items-center gap-1 rounded bg-[#0B63E5] px-2.5 py-1 text-[11px] font-semibold text-white shadow-2xs hover:bg-[#0256D0] transition-colors cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                              <span>New Matter</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 bg-[#faf8f4] border-t border-[#e2dfd5] flex items-center justify-between text-xs text-stone-500">
            <span>Showing <strong>{filteredClients.length}</strong> registered {filteredClients.length === 1 ? 'client' : 'clients'}</span>
            <span className="text-[11px]">Sorted alphabetically by firm instruction records</span>
          </div>
        </div>
      )}

      {/* CLIENT CREATION MODAL WITH SEPARATE INDIVIDUAL & CORPORATE FORMS */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <DraggableModal
            gripLabel={formType === 'Individual' ? 'INDIVIDUAL CLIENT REGISTRATION' : 'CORPORATE CLIENT REGISTRATION'}
            className="w-full max-w-2xl bg-white rounded-xl shadow-2xl border border-stone-300 overflow-hidden text-stone-800 my-6"
          >
            {/* Modal Header */}
            <div
              data-drag-handle="true"
              className="flex items-center justify-between bg-[#1a1d20] px-6 py-4 text-white cursor-grab active:cursor-grabbing select-none"
            >
              <div className="flex items-center space-x-3">
                {formType === 'Individual' ? (
                  <User className="h-6 w-6 text-[#f3ad82]" />
                ) : (
                  <Building2 className="h-6 w-6 text-[#0B63E5]" />
                )}
                <div>
                  <h3 className="font-serif font-bold text-base">
                    {formType === 'Individual' ? 'Individual Client Registration Form' : 'Corporate Entity Registration Form'}
                  </h3>
                  <p className="text-[11px] text-stone-300">
                    {formType === 'Individual'
                      ? 'Private client onboarding & personal KYC registration'
                      : 'Corporate entity, company registration & matters setup'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="rounded p-1 text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Form Selection Sub-Tabs */}
            <div className="flex border-b border-stone-200 bg-stone-50 px-6 pt-3">
              <button
                type="button"
                onClick={() => setFormType('Individual')}
                className={`flex items-center space-x-2 border-b-2 px-5 py-2.5 text-xs font-bold transition-all cursor-pointer ${
                  formType === 'Individual'
                    ? 'border-amber-600 text-amber-900 bg-white rounded-t-lg'
                    : 'border-transparent text-stone-500 hover:text-stone-900'
                }`}
              >
                <User className="h-4 w-4 text-amber-600" />
                <span>Individual Client Form</span>
              </button>

              <button
                type="button"
                onClick={() => setFormType('Corporate')}
                className={`flex items-center space-x-2 border-b-2 px-5 py-2.5 text-xs font-bold transition-all cursor-pointer ${
                  formType === 'Corporate'
                    ? 'border-[#0B63E5] text-[#0B63E5] bg-white rounded-t-lg'
                    : 'border-transparent text-stone-500 hover:text-stone-900'
                }`}
              >
                <Building2 className="h-4 w-4 text-[#0B63E5]" />
                <span>Corporate Client Form</span>
              </button>
            </div>

            {/* FORM BODY: INDIVIDUAL CLIENT */}
            {formType === 'Individual' && (
              <form onSubmit={handleIndividualSubmit} className="p-6 space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Full Name of Individual *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Dr. James Mwangi or Hon. Beatrice Kilonzo"
                      value={indName}
                      onChange={(e) => setIndName(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs font-semibold text-stone-900 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      National ID / Passport Number *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. ID No. 28910425"
                      value={indIdNumber}
                      onChange={(e) => setIndIdNumber(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs font-mono text-stone-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Occupation / Profession / Business
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Medical Consultant, Land Developer, Trustee"
                      value={indOccupation}
                      onChange={(e) => setIndOccupation(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs text-stone-900 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Residential Area / City Location
                    </label>
                    <input
                      type="text"
                      value={indCity}
                      onChange={(e) => setIndCity(e.target.value)}
                      placeholder="e.g. Nairobi (Karen Estates) or Nyali Mombasa"
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs text-stone-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Personal Email Address
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="e.g. client.private@gmail.com"
                      value={indEmail}
                      onChange={(e) => setIndEmail(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs font-mono text-stone-900 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Mobile Phone Number *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. +254 722 890 112"
                      value={indPhone}
                      onChange={(e) => setIndPhone(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs font-mono text-stone-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Next of Kin / Emergency Contact
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Mary Mwangi (+254 711 223 344)"
                      value={indEmergencyContact}
                      onChange={(e) => setIndEmergencyContact(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs text-stone-900 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Assigned Primary Advocate
                    </label>
                    <select
                      value={indAdvocate}
                      onChange={(e) => setIndAdvocate(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs font-semibold text-stone-900 focus:bg-white focus:outline-none"
                    >
                      {staffList.map((adv) => (
                        <option key={adv.id} value={adv.name}>
                          {adv.name} ({adv.practiceArea})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="border-t border-stone-200 pt-4 flex items-center justify-end space-x-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="rounded border border-stone-300 px-4 py-2 font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded bg-stone-900 px-4 py-2 font-bold text-white hover:bg-stone-800 cursor-pointer shadow-sm"
                  >
                    Save Individual Client Form
                  </button>
                </div>
              </form>
            )}

            {/* FORM BODY: CORPORATE CLIENT */}
            {formType === 'Corporate' && (
              <form onSubmit={handleCorporateSubmit} className="p-6 space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Registered Corporate / Company Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Safaricom PLC or Equity Bank Kenya Ltd"
                      value={corpName}
                      onChange={(e) => setCorpName(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs font-semibold text-stone-900 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Certificate of Incorporation No. *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. CPR/2012/89012"
                      value={corpRegNo}
                      onChange={(e) => setCorpRegNo(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs font-mono text-stone-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Industry Sector / Domain
                    </label>
                    <select
                      value={corpIndustry}
                      onChange={(e) => setCorpIndustry(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs font-semibold text-stone-900 focus:bg-white focus:outline-none"
                    >
                      <option value="Financial Services & Banking">Financial Services & Banking</option>
                      <option value="Telecommunications & FinTech">Telecommunications & FinTech</option>
                      <option value="Real Estate & Infrastructure">Real Estate & Infrastructure</option>
                      <option value="Aviation & Logistics">Aviation & Logistics</option>
                      <option value="Manufacturing & Energy">Manufacturing & Energy</option>
                      <option value="State Agency / Government">State Agency / Government Entity</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      General Counsel / Key Contact Person
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Wanjiru Ndegwa (General Counsel)"
                      value={corpContactPerson}
                      onChange={(e) => setCorpContactPerson(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs text-stone-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Official Corporate Email
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="e.g. legal@equitybank.co.ke"
                      value={corpEmail}
                      onChange={(e) => setCorpEmail(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs font-mono text-stone-900 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Corporate Phone / HQ Telephone
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. +254 20 226 2000"
                      value={corpPhone}
                      onChange={(e) => setCorpPhone(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs font-mono text-stone-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Registered Office HQ Location & City
                    </label>
                    <input
                      type="text"
                      value={corpCity}
                      onChange={(e) => setCorpCity(e.target.value)}
                      placeholder="e.g. Nairobi (Equity Centre, Upper Hill)"
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs text-stone-900 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Lead Relationship Partner
                    </label>
                    <select
                      value={corpLeadPartner}
                      onChange={(e) => setCorpLeadPartner(e.target.value)}
                      className="w-full rounded border border-stone-300 bg-stone-50 p-2 text-xs font-semibold text-stone-900 focus:bg-white focus:outline-none"
                    >
                      {staffList.map((adv) => (
                        <option key={adv.id} value={adv.name}>
                          {adv.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="border-t border-stone-200 pt-4 flex items-center justify-end space-x-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="rounded border border-stone-300 px-4 py-2 font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded bg-[#0B63E5] px-4 py-2 font-bold text-white hover:bg-[#0256D0] cursor-pointer shadow-sm"
                  >
                    Save Corporate Client Form
                  </button>
                </div>
              </form>
            )}
          </DraggableModal>
        </div>
      )}

      {/* EDIT CLIENT MODAL */}
      <EditClientModal
        isOpen={isEditModalOpen}
        client={editingClient}
        onClose={() => setIsEditModalOpen(false)}
        onSave={handleSaveEditedClient}
      />

      {/* DELETE CLIENT CONFIRMATION MODAL */}
      {clientToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-700">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 shrink-0">
                <Trash2 className="h-5 w-5 text-rose-600" />
              </div>
              <div>
                <h3 className="font-serif-title font-bold text-slate-900 text-base">
                  Delete Client Record
                </h3>
                <p className="text-xs text-rose-600 font-semibold">
                  Permanent removal from client directory
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-rose-100 bg-rose-50/60 p-3.5 text-xs text-slate-700 space-y-1.5">
              <p className="font-semibold text-slate-900">
                Are you sure you want to delete this client?
              </p>
              <p className="font-semibold text-slate-800">
                {clientToDelete.name} ({clientToDelete.type})
              </p>
              {(() => {
                const linkedCount = matters.filter(
                  (m) =>
                    m.clientId === clientToDelete.id ||
                    (m.clientName || '').toLowerCase() === (clientToDelete.name || '').toLowerCase()
                ).length;
                if (linkedCount > 0) {
                  return (
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 pt-1">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      <span>
                        This client is linked to {linkedCount} {linkedCount === 1 ? 'matter' : 'matters'} (existing matter files will remain intact).
                      </span>
                    </p>
                  );
                }
                return null;
              })()}
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              This action removes the client profile from the chambers directory and cloud database. This cannot be undone.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setClientToDelete(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-confirm-delete-client"
                onClick={handleConfirmDeleteClient}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700 transition cursor-pointer"
              >
                Yes, Delete Client
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
