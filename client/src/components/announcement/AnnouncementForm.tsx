import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { confirm } from '../ui/ConfirmDialog';
import { BookOpen, Clock, Send, X, Plus, ListPlus, StickyNote, Save, Pencil, Check,
  AlertTriangle, ArrowLeft, ChevronDown, GripVertical, Sparkles, Trash2, WifiOff, Calendar } from 'lucide-react';
import { DatePicker } from '../ui/date-picker';
import { TimePicker } from '../ui/time-picker';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { TITLE_PRESETS, formatMessageToHtml } from '../../lib/announcementPresets';
import PlatformSelector from './PlatformSelector';
import TipTapEditor from './TipTapEditor';
import SchedulePicker from './SchedulePicker';
import FileUploader from './FileUploader';
import PreviewPanel from './PreviewPanel';
import ConfirmBroadcastModal from './ConfirmBroadcastModal';
import LightboxPreviewModal from './LightboxPreviewModal';
import AIDraftModal from './AIDraftModal';
import LibraryModal from './LibraryModal';
import useAnnouncementForm, { createNewNoticeObj } from '../../hooks/useAnnouncementForm';
import CustomSelect from '../ui/custom-select';
import { googleCalendarAPI } from '../../services/api';

const AnnouncementForm: React.FC = () => {
  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState<string>('');
  const [editingTopicKey, setEditingTopicKey] = useState<string | null>(null);
  const [editingTopicText, setEditingTopicText] = useState<string>('');

  const {
    courses, platforms, loadingData, templates, selectedTemplate,
    broadcastMode, setBroadcastMode, fileCaption, setFileCaption, customText, setCustomText,
    notices, setNotices, closingText, setClosingText,
    selectedPlatforms, excludedAttachmentPlatforms, handlePlatformToggleAttachment, alreadySentPlatforms, waStatus,
    mentionAllPlatforms, handlePlatformToggleMention,
    pinPlatforms, handlePlatformTogglePin, pinDuration, setPinDuration,
    addToCalendar, setAddToCalendar, calendarStartDateTime, setCalendarStartDateTime, calendarEndDateTime, setCalendarEndDateTime, calendarLocation, setCalendarLocation,
    googleCalendarConnected,
    uploadedFiles, uploadProgress, uploading, dragActive,
    submitting, announcementId, showConfirmModal, scheduleDateTime, showSchedulePicker,
    previewTab, setPreviewTab, showLibraryModal, showAIModal,
    aiPrompt, setAiPrompt, aiDrafting, generatedDraft,
    previewFile, previewUrl, previewLoading, previewTextContent, previewTextError,
    fileInputRef, isEditMode, isOnline,
    handleNoticeFieldChange, handlePresetChange, handleTitleChange,
    handleCourseChange, handleDateChange,
    addSectionField, removeSectionField, handleSectionChange,
    addTopic, removeTopic, handleTopicDragStart, handleTopicDrop,
    addNote, removeNote, handleNoteTypeChange, handleNoteTextChange, handleTopicTextChange, handleNoteDragStart, handleNoteDrop,
    getShowTopics,
    handlePreview, handleOpenLibrary, handleAttachFromLibrary,
    handlePlatformToggle, removeAttachment,
    handleDrag, handleDrop, handleFileChange,
    handleTemplateApply, getCompiledMessage,
    handleSaveDraft, handleGenerateAIDraft, handleConfirmBroadcast, handleSendBroadcast,
    handleScheduleBroadcast, setScheduleDateTime, setShowSchedulePicker,
    setShowConfirmModal, setShowAIModal, setShowLibraryModal,
    setPreviewFile, setPreviewUrl, setGeneratedDraft
  } = useAnnouncementForm();

  const handleConnectGoogleCalendar = async () => {
    try {
      const res = await googleCalendarAPI.getAuthUrl();
      window.location.href = res.authUrl;
    } catch (e: any) {
      toast.error(e.response?.data?.error || 'Failed to get Google Calendar auth URL');
    }
  };

  if (loadingData) {
    return <div className="flex items-center justify-center min-h-[400px]"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>;
  }

  return (
    <div className="space-y-8">
      {!isOnline && (
        <div className="bg-accent-yellow/10 border border-accent-yellow/20 rounded-sm px-3 py-2 text-xs text-ink flex items-center gap-2 animate-in fade-in">
          <WifiOff className="w-3.5 h-3.5 text-ink-mute" />
          Offline — this notice will be saved locally and broadcast when you reconnect
        </div>
      )}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link to="/dashboard" className="p-2 -ml-2 text-ink-mute hover:text-ink hover:bg-canvas-soft rounded-sm transition-colors cursor-pointer" title="Back to Dashboard"><ArrowLeft className="w-5 h-5" /></Link>
          <div>
            <h1 className="text-display-md tracking-tight font-sans text-ink">{isEditMode ? 'Edit Broadcast' : 'New Broadcast'}</h1>
            <p className="text-sm text-ink-mute mt-1.5 font-sans">{isEditMode ? 'Modify your draft and broadcast when ready.' : 'Formulate and dispatch course notices to all active channels simultaneously.'}</p>
          </div>
        </div>
        {announcementId && <span className="text-[10px] font-mono text-ink-mute bg-canvas-soft border border-hairline px-2 py-1 rounded-sm">ID: {announcementId}</span>}
      </div>

      {templates.length > 0 && (
        <div className="flex items-center gap-3 p-3 bg-accent-violet/5 border border-accent-violet/20 rounded-sm">
          <span className="text-xs font-medium text-accent-violet">Quick-fill from template:</span>
          <CustomSelect
            value={selectedTemplate}
            onChange={(val) => handleTemplateApply(val)}
            placeholder="Select a template..."
            className="flex-1 max-w-[300px]"
            options={[
              { value: '', label: 'Select a template...' },
              ...templates.map((t: any) => ({ value: String(t.id), label: t.name })),
            ]}
          />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form onSubmit={(e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); handleConfirmBroadcast(); }} className="lg:col-span-7 bg-canvas border border-hairline rounded-lg p-3.5 sm:p-6 shadow-sm space-y-4 sm:space-y-6">
          <div className="flex flex-col sm:flex-row gap-1.5 sm:gap-2 p-1 bg-canvas-soft border border-hairline rounded-sm w-full sm:w-fit mb-4 sm:mb-6">
            <button type="button" onClick={() => setBroadcastMode('notice')} className={`flex-1 sm:flex-none text-center px-2 sm:px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer ${broadcastMode === 'notice' ? 'bg-primary text-on-primary shadow-sm' : 'text-ink-mute hover:text-ink hover:bg-canvas'}`}>📢 Structured Notice</button>
            <button type="button" onClick={() => setBroadcastMode('custom')} className={`flex-1 sm:flex-none text-center px-2 sm:px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer ${broadcastMode === 'custom' ? 'bg-primary text-on-primary shadow-sm' : 'text-ink-mute hover:text-ink hover:bg-canvas'}`}>✍️ Custom Text Notice</button>
            <button type="button" onClick={() => setBroadcastMode('share_file')} className={`flex-1 sm:flex-none text-center px-2 sm:px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer ${broadcastMode === 'share_file' ? 'bg-primary text-on-primary shadow-sm' : 'text-ink-mute hover:text-ink hover:bg-canvas'}`}>📎 Share File Only</button>
          </div>

          {broadcastMode === 'share_file' && (
            <div>
              <label className="block text-xs font-semibold text-ink-mute uppercase tracking-wider mb-1.5">Message / Caption (Optional)</label>
              <textarea value={fileCaption} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setFileCaption(e.target.value)} placeholder="Type an optional message to accompany the file(s)..." rows={4}
                className="appearance-none block w-full px-3 py-2 border border-hairline rounded-sm shadow-sm placeholder-ink-faint focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary text-sm text-ink hover:border-hairline-strong transition-all duration-150 resize-y min-h-[80px]" />
            </div>
          )}

          {broadcastMode === 'custom' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-ink-mute uppercase tracking-wider mb-1.5">Notice Title *</label>
                  <input type="text" required value={notices[0]?.title || ''} onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleTitleChange(0, e.target.value)} placeholder="e.g. Makeup Class Announcement"
                    className="appearance-none block w-full h-9 px-3 py-1.5 border border-hairline rounded-sm shadow-sm placeholder-ink-faint focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary text-sm text-ink hover:border-hairline-strong transition-all duration-150" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-mute uppercase tracking-wider mb-1.5">Target Course (Optional)</label>
                  <CustomSelect
                    value={notices[0]?.selectedCourseId || ''}
                    onChange={(val) => handleCourseChange(0, val)}
                    placeholder="General Notice (No Course)"
                    options={[
                      { value: '', label: 'General Notice (No Course)' },
                      ...courses.map((c: any) => ({ value: String(c.id), label: `${c.course_id} - ${c.course_name}` })),
                    ]}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-mute uppercase tracking-wider mb-1.5 flex items-center justify-between">
                  <span>Notice Body *</span>
                  <button type="button" onClick={() => setShowAIModal(true)}
                    className="flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-primary hover:text-primary-deep bg-primary/10 rounded-sm transition-all cursor-pointer border-none">
                    <Sparkles className="w-3.5 h-3.5" /> Draft with AI
                  </button>
                </label>
                <TipTapEditor value={customText} onChange={setCustomText} placeholder="Write your notice text here... Format it with fonts, bold, lists!" />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  <span className="text-[10px] font-medium text-ink-mute flex items-center mr-1">Presets:</span>
                  {[
                    { label: '📝 Quiz Alert', title: 'Quiz Alert', body: '📝 *Quiz Alert*\n\n📚 *Course:* [Course Name]\n📅 *Date:* [Date]\n⏰ *Time:* [Time]\n📝 *Topics:* [Topics]\n\nPlease be prepared and attend on time. Good luck! 🍀📖' },
                    { label: '📁 Assignment Deadline', title: 'Assignment Deadline', body: '📁 *Assignment Deadline*\n\n📚 *Course:* [Course Name]\n📅 *Deadline:* [Date & Time]\n📋 *Instructions:* [Details]\n\nPlease submit on time.' },
                    { label: '📅 Class Rescheduled', title: 'Class Rescheduled', body: '📅 *Class Rescheduled Notice*\n\n📚 *Course:* [Course Name]\n⏰ *New Slot:* [Date, Time & Room]\n\nPlease adjust your schedule accordingly.' },
                    { label: '❌ Class Cancelled', title: 'Class Cancelled', body: '❌ *Class Cancellation Notice*\n\n📚 *Course:* [Course Name]\n📅 *Date:* [Date]\n\nClass is cancelled for today. Make-up schedule will be shared later.' }
                  ].map(preset => (
                    <button key={preset.title} type="button"
                      onClick={() => { handleTitleChange(0, preset.title); setCustomText(formatMessageToHtml(preset.body)); toast.success(`Preset "${preset.title}" loaded`); }}
                      className="px-2 py-0.5 text-[10px] font-medium rounded-full border border-hairline bg-canvas hover:bg-canvas-soft text-ink-mute hover:text-ink transition-all cursor-pointer">
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {broadcastMode === 'notice' && (
            <div className="space-y-6">
              {notices.map((notice: any, nIdx: number) => {
                const showTopics = getShowTopics(notice);
                return (
                  <div key={notice.id || nIdx} className="border border-hairline rounded-md bg-canvas shadow-sm transition-all">
                    <div onClick={() => handleNoticeFieldChange(nIdx, 'isExpanded', !notice.isExpanded)}
                      className="flex items-center justify-between px-3 py-2.5 sm:px-4 sm:py-3 bg-canvas-soft border-b border-hairline cursor-pointer select-none hover:bg-canvas-soft-strong transition-colors rounded-t-md">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-ink">Notice #{nIdx + 1}: {notice.title || 'Untitled'}</span>
                        <span className="text-[10px] font-mono text-ink-mute bg-canvas border border-hairline px-1.5 py-0.5 rounded-sm uppercase">{notice.category}</span>
                      </div>
                      <div className="flex items-center gap-3" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
                        {notices.length > 1 && (
                          <button type="button" onClick={async () => {
                            if (await confirm(`Are you sure you want to delete Notice #${nIdx + 1}?`, { title: 'Delete Notice', variant: 'danger', confirmLabel: 'Delete' })) {
                              setNotices((prev: any[]) => prev.filter((_: any, idx: number) => idx !== nIdx));
                              toast.success(`Notice #${nIdx + 1} deleted`);
                            }
                          }}
                            className="p-1 text-ink-mute hover:text-accent-tomato hover:bg-accent-tomato/10 rounded transition-colors cursor-pointer border-none bg-transparent" title="Delete Notice">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                        <button type="button" onClick={() => handleNoticeFieldChange(nIdx, 'isExpanded', !notice.isExpanded)}
                          className="p-1 text-ink-mute hover:text-ink hover:bg-canvas rounded transition-colors cursor-pointer border-none bg-transparent">
                          <ChevronDown className={`w-4 h-4 transform transition-transform duration-200 ${notice.isExpanded ? 'rotate-180' : ''}`} />
                        </button>
                      </div>
                    </div>

                    {notice.isExpanded && (
                      <div className="p-2.5 sm:p-4 space-y-4 sm:space-y-5">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                          <div>
                            <label className="block text-xs font-semibold text-ink-mute uppercase tracking-wider mb-1.5">Notice Preset</label>
                            <CustomSelect
                              value={notice.titlePreset}
                              onChange={(val) => handlePresetChange(nIdx, val)}
                              options={TITLE_PRESETS.map((p: any) => ({ value: p.value, label: p.label }))}
                            />
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              {[
                                { value: 'Quiz - 1', label: '📝 Quiz' }, { value: 'Class Cancelled', label: '❌ Cancel' },
                                { value: 'Assignment', label: '📁 Assignment' }, { value: 'Routine Change', label: '📅 Routine' },
                                { value: 'General Notice', label: '📣 General' }
                              ].map(btn => (
                                <button key={btn.value} type="button" onClick={() => handlePresetChange(nIdx, btn.value)}
                                  className={`px-2 py-0.5 text-[10px] font-medium rounded-full border transition-all cursor-pointer ${notice.titlePreset === btn.value ? 'bg-primary border-primary text-on-primary shadow-sm scale-102 font-semibold' : 'bg-canvas hover:bg-canvas-soft border-hairline text-ink-mute hover:text-ink'}`}>
                                  {btn.label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-ink-mute uppercase tracking-wider mb-1.5">Title Text *</label>
                            <input type="text" value={notice.title} onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleTitleChange(nIdx, e.target.value)} placeholder="e.g. Quiz - 4"
                              className="appearance-none block w-full h-9 px-3 py-1.5 border border-hairline rounded-sm shadow-sm placeholder-ink-faint focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary text-sm text-ink hover:border-hairline-strong transition-all duration-150" />
                          </div>
                        </div>

                        {/* Course & Date Context */}
                        <div className="pt-2 border-t border-hairline/70 space-y-3">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary flex items-center gap-1.5 pb-1 border-b border-hairline/40">
                            <BookOpen className="w-4 h-4 text-primary" /> Course & Date Context
                          </h4>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className={(notice.category === 'syllabus' || notice.category === 'suggestion') ? "md:col-span-2" : ""}>
                              <label className="block text-[11px] font-medium text-ink-mute mb-1">Target Course</label>
                              <CustomSelect
                                value={notice.selectedCourseId}
                                onChange={(val) => handleCourseChange(nIdx, val)}
                                placeholder="General Notice (No Course)"
                                options={[
                                  { value: '', label: 'General Notice (No Course)' },
                                  ...courses.map((c: any) => ({ value: String(c.id), label: `${c.course_id} - ${c.course_name}` })),
                                ]}
                              />
                            </div>
                            {(notice.category !== 'syllabus' && notice.category !== 'suggestion') && (
                              <div>
                                <label className="block text-[11px] font-medium text-ink-mute mb-1">Event Date</label>
                                <DatePicker value={notice.selectedDate} onChange={(val: string) => handleDateChange(nIdx, val)} placeholder="Select Event Date" />
                              </div>
                            )}
                          </div>
                        </div>

                        {(notice.category !== 'class_cancel' && notice.category !== 'syllabus' && notice.category !== 'suggestion' || (notice.category === 'class_cancel' && (notice.makeupStatus === 'rescheduled' || notice.makeupStatus === 'online'))) && (
                          <div className="pt-3 border-t border-hairline/70 space-y-3">
                            <div className="flex items-center justify-between pb-1 border-b border-hairline/40">
                              <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary flex items-center gap-1.5">
                                <Clock className="w-4 h-4 text-primary" /> Timings & Class Rooms (Sections)
                              </h4>
                              <button type="button" onClick={() => addSectionField(nIdx)} className="flex items-center text-xs font-semibold text-primary hover:text-primary-deep cursor-pointer border-none bg-transparent">
                                <Plus className="w-3.5 h-3.5 mr-1" /> Add Section
                              </button>
                            </div>
                            <div className="space-y-3">
                              {notice.sections.map((sec: any, idx: number) => (
                                <div key={idx} className="p-3 bg-canvas-soft/40 border border-hairline/60 rounded-md space-y-3">
                                  <div className="flex items-center justify-between pb-1.5 border-b border-hairline/40">
                                    <span className="text-[11px] font-bold text-ink-secondary uppercase tracking-wider flex items-center gap-1.5">
                                      Section {sec.name ? `(${sec.name})` : `#${idx + 1}`}
                                    </span>
                                    {notice.sections.length > 1 && (
                                      <button type="button" onClick={() => removeSectionField(nIdx, idx)} className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold text-accent-tomato hover:bg-accent-tomato/10 rounded transition-colors cursor-pointer border-none bg-transparent" title="Remove section">
                                        <X className="w-3.5 h-3.5" /> Remove
                                      </button>
                                    )}
                                  </div>
                                  
                                  {/* Row 1: Section, Date (Optional), & Time Option */}
                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                                    <div className="sm:col-span-2">
                                      <label className="block text-[10px] font-semibold text-ink-mute uppercase tracking-wider mb-1 whitespace-nowrap">Section *</label>
                                      <input type="text" required value={sec.name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleSectionChange(nIdx, idx, 'name', e.target.value)} placeholder="e.g. A"
                                        className="w-full h-9 px-3 py-1.5 border border-hairline rounded-sm text-xs bg-canvas text-ink focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary text-center font-bold" />
                                    </div>

                                    <div className="sm:col-span-5">
                                      <label className="block text-[10px] font-semibold text-ink-mute uppercase tracking-wider mb-1 whitespace-nowrap">Date (Optional)</label>
                                      <DatePicker
                                        value={sec.date || ''}
                                        onChange={(val: string) => handleSectionChange(nIdx, idx, 'date', val)}
                                        placeholder="Inherit Event Date"
                                      />
                                    </div>

                                    <div className="sm:col-span-5">
                                      <label className="block text-[10px] font-semibold text-ink-mute uppercase tracking-wider mb-1 whitespace-nowrap">Time Option</label>
                                      <CustomSelect
                                        value={sec.timeOption || 'select'}
                                        onChange={(opt) => {
                                          handleSectionChange(nIdx, idx, 'timeOption', opt);
                                          if (opt !== 'select' && opt !== 'custom') handleSectionChange(nIdx, idx, 'startTime', '');
                                        }}
                                        options={[
                                          { value: 'select', label: '⏱️ Set Time' },
                                          { value: 'custom', label: '✏️ Custom Text' },
                                          { value: 'tbd', label: '⏳ Not Decided' },
                                          { value: 'none', label: '❌ No Time' },
                                        ]}
                                        size="sm"
                                      />
                                    </div>
                                  </div>

                                  {/* Row 1b: Timings / Custom Time Text */}
                                  {sec.timeOption === 'custom' ? (
                                    <div className="pt-1">
                                      <label className="block text-[10px] font-semibold text-ink-mute uppercase tracking-wider mb-1 whitespace-nowrap">Custom Time Text</label>
                                      <input type="text" value={sec.startTime || ''} onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleSectionChange(nIdx, idx, 'startTime', e.target.value)} placeholder="e.g. 11:30 AM (Tentative)"
                                        className="w-full h-9 px-3 py-1.5 border border-hairline rounded-sm text-xs bg-canvas text-ink focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" />
                                    </div>
                                  ) : (!sec.timeOption || sec.timeOption === 'select') ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                                      <div>
                                        <label className="block text-[10px] font-semibold text-ink-mute uppercase tracking-wider mb-1 whitespace-nowrap">Start Time</label>
                                        <TimePicker value={sec.startTime || ''} onChange={(val: string) => handleSectionChange(nIdx, idx, 'startTime', val)} placeholder="Start Time" className="text-xs" />
                                      </div>
                                      <div>
                                        <div className="flex items-center justify-between mb-1 gap-2">
                                          <label className="block text-[10px] font-semibold text-ink-mute uppercase tracking-wider whitespace-nowrap">End Time</label>
                                          <label className="inline-flex items-center text-[10px] font-semibold text-primary cursor-pointer select-none whitespace-nowrap">
                                            <input type="checkbox" checked={sec.hasEndTime !== false} onChange={(e: React.ChangeEvent<HTMLInputElement>) => { handleSectionChange(nIdx, idx, 'hasEndTime', e.target.checked); if (!e.target.checked) handleSectionChange(nIdx, idx, 'endTime', ''); }} className="mr-1 accent-primary w-3 h-3 cursor-pointer" /> Range
                                          </label>
                                        </div>
                                        {sec.hasEndTime !== false ? (
                                          <TimePicker value={sec.endTime || ''} onChange={(val: string) => handleSectionChange(nIdx, idx, 'endTime', val)} placeholder="End Time" className="text-xs" />
                                        ) : (
                                          <div className="w-full px-2 py-1.5 border border-dashed border-hairline bg-canvas-soft rounded-sm text-[10px] text-ink-mute font-medium text-center h-9 flex items-center justify-center select-none">Singular</div>
                                        )}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="pt-1">
                                      <label className="block text-[10px] font-semibold text-ink-mute uppercase tracking-wider mb-1 whitespace-nowrap">Timing Status</label>
                                      <div className="w-full px-3 py-1.5 border border-dashed border-hairline bg-canvas-soft rounded-sm text-xs text-ink-mute h-9 flex items-center justify-center select-none font-medium">
                                        {sec.timeOption === 'tbd' ? '⏳ Will announce later' : '❌ No time needed'}
                                      </div>
                                    </div>
                                  )}

                                  {/* Row 2: Location & Classroom */}
                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-1 border-t border-hairline-cool/40">
                                    <div className={sec.mode === 'Offline' ? "sm:col-span-8" : "sm:col-span-12"}>
                                      <label className="block text-[10px] font-semibold text-ink-mute uppercase tracking-wider mb-1">Classroom / Room Mode</label>
                                      <CustomSelect
                                        value={sec.mode}
                                        disabled={notice.makeupStatus === 'online'}
                                        onChange={(val) => handleSectionChange(nIdx, idx, 'mode', val)}
                                        options={[
                                          { value: 'Offline', label: '🏫 Offline (On Campus Room)' },
                                          { value: 'Online', label: '📍 Online (Virtually)' },
                                        ]}
                                        size="sm"
                                      />
                                    </div>
                                    {sec.mode === 'Offline' && (
                                      <div className="sm:col-span-4">
                                        <label className="block text-[10px] font-semibold text-ink-mute uppercase tracking-wider mb-1">Room #</label>
                                        <input type="text" value={sec.room} onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleSectionChange(nIdx, idx, 'room', e.target.value)} placeholder="e.g. 611"
                                          className="w-full h-9 px-3 py-1.5 border border-hairline rounded-sm text-xs bg-canvas text-ink focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-medium" />
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {notice.category === 'class_cancel' && (
                          <div className="pt-3 border-t border-hairline/70 space-y-2">
                            <label className="block text-xs font-semibold text-ink-mute uppercase tracking-wider mb-1">Make-up / Rescheduling Option</label>
                            <CustomSelect
                              value={notice.makeupStatus}
                              onChange={(statusVal) => {
                                handleNoticeFieldChange(nIdx, 'makeupStatus', statusVal);
                                if (statusVal === 'online') {
                                  setNotices((prev: any[]) => {
                                    const u = [...prev];
                                    u[nIdx].sections = u[nIdx].sections.map((s: any) => ({ ...s, mode: 'Online', room: '' }));
                                    return u;
                                  });
                                }
                              }}
                              options={[
                                { value: 'later', label: '⏰ Make-up time will be shared later' },
                                { value: 'rescheduled', label: '📅 Rescheduled to new time/room slot' },
                                { value: 'online', label: '📍 Held Online instead (at same/new time)' },
                                { value: 'none', label: '❌ Just Cancelled (No make-up)' },
                                { value: 'custom', label: '✏️ Custom Rescheduling Details...' },
                              ]}
                            />
                            {notice.makeupStatus === 'custom' && (
                              <div className="mt-2.5">
                                <label className="block text-[11px] font-semibold text-ink-mute mb-1">Custom Make-up / Rescheduling Text *</label>
                                <textarea required value={notice.customMakeupText} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => handleNoticeFieldChange(nIdx, 'customMakeupText', e.target.value)} placeholder="e.g. Makeup class on Friday at 3:00 PM in Room 602."
                                  rows={Math.min(4, Math.max(2, Math.ceil((notice.customMakeupText || '').length / 50)))}
                                  className="appearance-none block w-full px-3 py-1.5 border border-hairline rounded-sm shadow-sm placeholder-ink-faint focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary text-sm text-ink hover:border-hairline-strong transition-all duration-150 font-sans resize-y min-h-[42px] leading-relaxed" />
                              </div>
                            )}
                          </div>
                        )}

                        {showTopics && (
                          <div className="pt-3 border-t border-hairline/70 space-y-3">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary flex items-center gap-1.5 pb-1 border-b border-hairline/40">
                              <ListPlus className="w-4 h-4 text-primary" /> {notice.category === 'syllabus' ? 'Syllabus Details' : notice.category === 'suggestion' ? 'Suggestions' : 'Topics / Syllabus'}
                            </h4>
                            <div className="flex gap-2 items-start">
                              <textarea
                                value={notice.currentTopic || ''}
                                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => handleNoticeFieldChange(nIdx, 'currentTopic', e.target.value)}
                                onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addTopic(nIdx); } }}
                                placeholder={notice.category === 'syllabus' ? 'Type syllabus detail...' : notice.category === 'suggestion' ? 'Type suggestion...' : 'Type topic and press Enter...'}
                                rows={Math.min(3, Math.max(1, Math.ceil((notice.currentTopic || '').length / 40)))}
                                className="flex-1 px-3 py-1.5 border border-hairline rounded-sm text-xs focus:outline-none focus:ring-1 focus:ring-primary resize-y min-h-[36px] leading-relaxed text-ink bg-canvas font-sans"
                              />
                              <button type="button" onClick={() => addTopic(nIdx)} className="px-3 py-2 border border-hairline hover:border-hairline-strong rounded-sm text-xs font-medium text-ink bg-canvas transition-colors cursor-pointer flex-shrink-0 mt-0.5">Add</button>
                            </div>
                            {notice.topics.length > 0 && (
                              <div className="space-y-1.5 max-h-[220px] overflow-y-auto p-1.5 border border-hairline rounded-sm bg-canvas">
                                {notice.topics.map((t: string, i: number) => {
                                  const topicKey = `${nIdx}-${i}`;
                                  const isEditing = editingTopicKey === topicKey;
                                  if (isEditing) {
                                    return (
                                      <div key={i} className="flex items-start gap-1.5 py-1 px-1.5 bg-canvas border border-primary/40 rounded-sm shadow-xs">
                                        <span className="text-ink-mute font-bold text-xs flex-shrink-0 mt-1">•</span>
                                        <textarea
                                          value={editingTopicText}
                                          onChange={(e) => setEditingTopicText(e.target.value)}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter' && !e.shiftKey) {
                                              e.preventDefault();
                                              if (editingTopicText.trim()) handleTopicTextChange(nIdx, i, editingTopicText.trim());
                                              setEditingTopicKey(null);
                                            } else if (e.key === 'Escape') {
                                              setEditingTopicKey(null);
                                            }
                                          }}
                                          autoFocus
                                          rows={Math.min(4, Math.max(1, Math.ceil(editingTopicText.length / 40)))}
                                          className="flex-1 px-2 py-1 text-xs border border-hairline rounded focus:outline-none focus:ring-1 focus:ring-primary text-ink bg-canvas font-sans resize-y min-h-[32px] leading-relaxed"
                                        />
                                        <div className="flex items-center gap-1 flex-shrink-0 mt-0.5">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (editingTopicText.trim()) handleTopicTextChange(nIdx, i, editingTopicText.trim());
                                              setEditingTopicKey(null);
                                            }}
                                            title="Save"
                                            className="p-1 text-emerald-600 hover:text-emerald-700 rounded hover:bg-emerald-50 transition-colors cursor-pointer"
                                          >
                                            <Check className="w-4 h-4" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setEditingTopicKey(null)}
                                            title="Cancel"
                                            className="p-1 text-ink-mute hover:text-accent-tomato rounded hover:bg-canvas-soft transition-colors cursor-pointer"
                                          >
                                            <X className="w-4 h-4" />
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  }
                                  return (
                                    <div key={i} draggable={!editingTopicKey} onDragStart={(e: React.DragEvent<HTMLDivElement>) => handleTopicDragStart(e, nIdx, i)} onDragOver={(e: React.DragEvent<HTMLDivElement>) => e.preventDefault()} onDrop={(e: React.DragEvent<HTMLDivElement>) => handleTopicDrop(e, nIdx, i)}
                                      className="flex items-start justify-between text-xs text-ink-secondary py-1.5 px-2 hover:bg-canvas-soft rounded-sm border border-transparent hover:border-hairline transition-all duration-150 cursor-move group">
                                      <div className="flex items-start gap-1.5 min-w-0 flex-1 pr-2">
                                        <GripVertical className="w-3.5 h-3.5 text-ink-mute cursor-grab active:cursor-grabbing flex-shrink-0 mt-0.5" />
                                        <span
                                          onDoubleClick={() => { setEditingTopicKey(topicKey); setEditingTopicText(t); }}
                                          title="Double click to edit"
                                          className="text-ink break-words leading-relaxed flex-1 select-text cursor-text">
                                          • {t}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-1 flex-shrink-0 mt-0.5">
                                        <button type="button" draggable={false} onPointerDown={(e: React.PointerEvent) => e.stopPropagation()} onMouseDown={(e: React.MouseEvent) => e.stopPropagation()} onClick={() => { setEditingTopicKey(topicKey); setEditingTopicText(t); }}
                                          title="Edit Topic"
                                          className="text-ink-mute hover:text-primary cursor-pointer border-none bg-transparent p-0.5 transition-colors">
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                        <button type="button" draggable={false} onPointerDown={(e: React.PointerEvent) => e.stopPropagation()} onMouseDown={(e: React.MouseEvent) => e.stopPropagation()} onClick={() => removeTopic(nIdx, i)}
                                          title="Delete Topic"
                                          className="text-ink-mute hover:text-accent-tomato cursor-pointer border-none bg-transparent p-0.5 transition-colors">
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="pt-3 border-t border-hairline/70 space-y-3">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary flex items-center gap-1.5 pb-1 border-b border-hairline/40">
                            <StickyNote className="w-4 h-4 text-primary" /> Instructions & Notes
                          </h4>
                          <div className="flex gap-2 items-start">
                            <CustomSelect
                              value={notice.noteType || 'note'}
                              onChange={(val) => handleNoticeFieldChange(nIdx, 'noteType', val)}
                              options={[
                                { value: 'note', label: '📝 Note' },
                                { value: 'instruction', label: '📋 Instruction' },
                                { value: 'important', label: '⚠️ Important' },
                              ]}
                              size="sm"
                              triggerClassName="w-32"
                            />
                            <textarea
                              value={notice.currentNote || ''}
                              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => handleNoticeFieldChange(nIdx, 'currentNote', e.target.value)}
                              onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addNote(nIdx); } }}
                              placeholder="Add cover page / submit slides link..."
                              rows={Math.min(4, Math.max(1, Math.ceil((notice.currentNote || '').length / 40)))}
                              className="flex-1 px-3 py-1.5 border border-hairline rounded-sm text-xs focus:outline-none focus:ring-1 focus:ring-primary resize-y min-h-[36px] leading-relaxed text-ink bg-canvas font-sans"
                            />
                            <button type="button" onClick={() => addNote(nIdx)} className="px-3 py-2 border border-hairline hover:border-hairline-strong rounded-sm text-xs font-medium text-ink bg-canvas transition-colors cursor-pointer flex-shrink-0 mt-0.5">Add</button>
                          </div>
                          {notice.notes.length > 0 && (
                            <div className="space-y-1.5 max-h-[260px] overflow-y-auto p-1.5 border border-hairline rounded-sm bg-canvas">
                              {notice.notes.map((n: any, i: number) => {
                                const isObj = typeof n === 'object' && n !== null;
                                const text = isObj ? n.text : n;
                                const type = isObj ? n.type : 'note';
                                const typeLabel = type === 'instruction' ? 'Instruction' : type === 'important' ? 'Important' : 'Note';
                                const badgeColor = type === 'instruction' ? 'bg-primary/10 text-primary' : type === 'important' ? 'bg-accent-tomato/10 text-accent-tomato' : 'bg-accent-violet/10 text-accent-violet';
                                const BadgeIcon = type === 'instruction' ? BookOpen : type === 'important' ? AlertTriangle : StickyNote;
                                const noteKey = `${nIdx}-${i}`;
                                const isEditing = editingNoteKey === noteKey;

                                if (isEditing) {
                                  return (
                                    <div key={i} className="flex items-start gap-1.5 py-1.5 px-2 bg-canvas border border-primary/40 rounded-sm shadow-xs">
                                      <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                          <button type="button" className={`px-1.5 py-0.5 rounded-[3px] text-[10px] font-bold uppercase ${badgeColor} flex items-center gap-1 hover:brightness-95 cursor-pointer transition-all border-none focus:outline-none flex-shrink-0 mt-0.5`}>
                                            <BadgeIcon className="w-2.5 h-2.5" /> {typeLabel}
                                          </button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent className="w-28 bg-canvas border border-hairline shadow-lg p-1 text-xs">
                                          <DropdownMenuItem onSelect={() => handleNoteTypeChange(nIdx, i, 'note')} className="flex items-center gap-1.5 px-2 py-1 hover:bg-canvas-soft rounded cursor-pointer text-ink font-semibold"><StickyNote className="w-3.5 h-3.5 text-accent-violet" /> Note</DropdownMenuItem>
                                          <DropdownMenuItem onSelect={() => handleNoteTypeChange(nIdx, i, 'instruction')} className="flex items-center gap-1.5 px-2 py-1 hover:bg-canvas-soft rounded cursor-pointer text-ink font-semibold"><BookOpen className="w-3.5 h-3.5 text-primary" /> Instruction</DropdownMenuItem>
                                          <DropdownMenuItem onSelect={() => handleNoteTypeChange(nIdx, i, 'important')} className="flex items-center gap-1.5 px-2 py-1 hover:bg-canvas-soft rounded cursor-pointer text-ink font-semibold"><AlertTriangle className="w-3.5 h-3.5 text-accent-tomato" /> Important</DropdownMenuItem>
                                        </DropdownMenuContent>
                                      </DropdownMenu>
                                      <textarea
                                        value={editingNoteText}
                                        onChange={(e) => setEditingNoteText(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' && !e.shiftKey) {
                                            e.preventDefault();
                                            if (editingNoteText.trim()) handleNoteTextChange(nIdx, i, editingNoteText.trim());
                                            setEditingNoteKey(null);
                                          } else if (e.key === 'Escape') {
                                            setEditingNoteKey(null);
                                          }
                                        }}
                                        autoFocus
                                        rows={Math.min(6, Math.max(2, Math.ceil(editingNoteText.length / 40)))}
                                        className="flex-1 px-2.5 py-1 text-xs border border-hairline rounded focus:outline-none focus:ring-1 focus:ring-primary text-ink bg-canvas font-sans resize-y min-h-[42px] leading-relaxed"
                                      />
                                      <div className="flex items-center gap-1 flex-shrink-0 mt-0.5">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (editingNoteText.trim()) handleNoteTextChange(nIdx, i, editingNoteText.trim());
                                            setEditingNoteKey(null);
                                          }}
                                          title="Save (Enter)"
                                          className="p-1 text-emerald-600 hover:text-emerald-700 rounded hover:bg-emerald-50 transition-colors cursor-pointer"
                                        >
                                          <Check className="w-4 h-4" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setEditingNoteKey(null)}
                                          title="Cancel (Esc)"
                                          className="p-1 text-ink-mute hover:text-accent-tomato rounded hover:bg-canvas-soft transition-colors cursor-pointer"
                                        >
                                          <X className="w-4 h-4" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                }

                                return (
                                  <div key={i} draggable={!editingNoteKey} onDragStart={(e: React.DragEvent<HTMLDivElement>) => handleNoteDragStart(e, nIdx, i)} onDragOver={(e: React.DragEvent<HTMLDivElement>) => e.preventDefault()} onDrop={(e: React.DragEvent<HTMLDivElement>) => handleNoteDrop(e, nIdx, i)}
                                    className="flex items-start justify-between text-xs text-ink-secondary py-1.5 px-2 hover:bg-canvas-soft rounded-sm border border-transparent hover:border-hairline transition-all duration-150 cursor-move group">
                                    <div className="flex items-start gap-1.5 min-w-0 flex-1 pr-2">
                                      <GripVertical className="w-3.5 h-3.5 text-ink-mute cursor-grab active:cursor-grabbing flex-shrink-0 mt-0.5" />
                                      <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                          <button type="button" draggable={false} onPointerDown={(e: React.PointerEvent) => e.stopPropagation()} onMouseDown={(e: React.MouseEvent) => e.stopPropagation()}
                                            className={`px-1.5 py-0.5 rounded-[3px] text-[10px] font-bold uppercase ${badgeColor} flex items-center gap-1 hover:brightness-95 cursor-pointer transition-all border-none focus:outline-none flex-shrink-0 mt-0.5`}>
                                            <BadgeIcon className="w-2.5 h-2.5" /> {typeLabel}
                                          </button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent className="w-28 bg-canvas border border-hairline shadow-lg p-1 text-xs">
                                          <DropdownMenuItem onSelect={() => handleNoteTypeChange(nIdx, i, 'note')} className="flex items-center gap-1.5 px-2 py-1 hover:bg-canvas-soft rounded cursor-pointer text-ink font-semibold"><StickyNote className="w-3.5 h-3.5 text-accent-violet" /> Note</DropdownMenuItem>
                                          <DropdownMenuItem onSelect={() => handleNoteTypeChange(nIdx, i, 'instruction')} className="flex items-center gap-1.5 px-2 py-1 hover:bg-canvas-soft rounded cursor-pointer text-ink font-semibold"><BookOpen className="w-3.5 h-3.5 text-primary" /> Instruction</DropdownMenuItem>
                                          <DropdownMenuItem onSelect={() => handleNoteTypeChange(nIdx, i, 'important')} className="flex items-center gap-1.5 px-2 py-1 hover:bg-canvas-soft rounded cursor-pointer text-ink font-semibold"><AlertTriangle className="w-3.5 h-3.5 text-accent-tomato" /> Important</DropdownMenuItem>
                                        </DropdownMenuContent>
                                      </DropdownMenu>
                                      <span
                                        onDoubleClick={() => { setEditingNoteKey(noteKey); setEditingNoteText(text); }}
                                        title="Double click to edit"
                                        className="text-ink break-words leading-relaxed flex-1 select-text cursor-text">
                                        {text}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1 flex-shrink-0 mt-0.5">
                                      <button type="button" draggable={false} onPointerDown={(e: React.PointerEvent) => e.stopPropagation()} onMouseDown={(e: React.MouseEvent) => e.stopPropagation()} onClick={() => { setEditingNoteKey(noteKey); setEditingNoteText(text); }}
                                        title="Edit Instruction / Note"
                                        className="text-ink-mute hover:text-primary cursor-pointer border-none bg-transparent p-0.5 transition-colors">
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button type="button" draggable={false} onPointerDown={(e: React.PointerEvent) => e.stopPropagation()} onMouseDown={(e: React.MouseEvent) => e.stopPropagation()} onClick={() => removeNote(nIdx, i)}
                                        title="Delete Instruction / Note"
                                        className="text-ink-mute hover:text-accent-tomato cursor-pointer border-none bg-transparent p-0.5 transition-colors">
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              <button type="button" onClick={() => setNotices((prev: any[]) => { const lastCourseId = prev[prev.length - 1]?.selectedCourseId || ''; return [...prev, { ...createNewNoticeObj(prev.length), selectedCourseId: lastCourseId }]; })}
                className="w-full flex items-center justify-center py-2.5 px-4 border border-dashed border-primary hover:border-primary-deep rounded bg-canvas hover:bg-canvas-soft text-sm font-semibold text-primary hover:text-primary-deep transition-all cursor-pointer shadow-sm">
                <Plus className="w-4 h-4 mr-2" /> Add Another Notice
              </button>

              <div className="bg-canvas border border-hairline rounded-md p-3 sm:p-4 space-y-2">
                <label className="block text-xs font-semibold text-ink-mute uppercase tracking-wider">Global Closing / Remarks Text (Optional)</label>
                <textarea value={closingText} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setClosingText(e.target.value)} placeholder="e.g. Please be prepared and attend on time. Good luck! 🍀📖" rows={3}
                  className="appearance-none block w-full px-3 py-2 border border-hairline rounded-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary text-sm text-ink font-sans resize-y min-h-[60px]" />
              </div>
            </div>
          )}

          <FileUploader fileInputRef={fileInputRef} uploadedFiles={uploadedFiles} uploading={uploading} uploadProgress={uploadProgress}
            dragActive={dragActive} onDrag={handleDrag} onDrop={handleDrop} onFileChange={handleFileChange} onRemove={removeAttachment}
            onChooseFromLibrary={handleOpenLibrary} />

          <PlatformSelector 
            platforms={platforms} 
            selectedPlatforms={selectedPlatforms} 
            onToggle={handlePlatformToggle} 
            waStatus={waStatus} 
            alreadySentPlatforms={alreadySentPlatforms} 
            hasAttachments={uploadedFiles.length > 0}
            excludedAttachmentPlatforms={excludedAttachmentPlatforms}
            onToggleAttachment={handlePlatformToggleAttachment}
            mentionAllPlatforms={mentionAllPlatforms}
            onToggleMention={handlePlatformToggleMention}
            pinPlatforms={pinPlatforms}
            onTogglePin={handlePlatformTogglePin}
            pinDuration={pinDuration}
            onChangePinDuration={setPinDuration}
          />

          {/* Google Calendar Section */}
          <div className="pt-4 border-t border-hairline-cool space-y-4">
            <div className="bg-canvas border border-hairline rounded-lg p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-primary" />
                  <h4 className="text-sm font-semibold text-ink">Google Calendar Sync</h4>
                </div>
                {googleCalendarConnected === null ? (
                  <span className="text-xs text-ink-mute">Checking status...</span>
                ) : googleCalendarConnected ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] uppercase font-bold bg-emerald-50/50 text-emerald-700 border border-emerald-100">Connected</span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] uppercase font-bold bg-accent-tomato/10 text-accent-tomato border border-accent-tomato/20">Not Connected</span>
                )}
              </div>

              {!googleCalendarConnected && (
                <div className="bg-accent-yellow/5 border border-accent-yellow/20 rounded-sm p-3 space-y-2">
                  <p className="text-xs text-ink-mute leading-relaxed">
                    Connect your Google Account to automatically create calendar events for this announcement. Events will be created/updated when you save or broadcast, and removed if you uncheck this option or delete the announcement.
                  </p>
                  <button type="button" onClick={handleConnectGoogleCalendar} disabled={submitting}
                    className="w-full flex items-center justify-center gap-2 py-2 px-3 border border-hairline rounded-sm text-sm font-medium text-ink bg-canvas hover:bg-canvas-soft transition-colors cursor-pointer disabled:opacity-50">
                    <span className="text-xs">Connect Google Account</span>
                  </button>
                </div>
              )}

              {googleCalendarConnected && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <input type="checkbox" id="add-to-calendar" checked={addToCalendar}
                      onChange={(e) => setAddToCalendar(e.target.checked)}
                      className="w-4 h-4 rounded border-hairline text-primary focus:ring-primary" />
                    <label htmlFor="add-to-calendar" className="text-sm font-medium text-ink cursor-pointer select-none">
                      Add this announcement to Google Calendar
                    </label>
                  </div>

                  {addToCalendar && (
                    <div className="space-y-3 pt-3 border-t border-hairline/50">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[11px] font-semibold text-ink-mute uppercase tracking-wider mb-1.5">Event Start</label>
                          <input type="datetime-local" value={calendarStartDateTime} onChange={(e) => setCalendarStartDateTime(e.target.value)}
                            className="w-full h-9 px-3 py-1.5 border border-hairline rounded-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-primary text-xs text-ink bg-canvas" />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-ink-mute uppercase tracking-wider mb-1.5">Event End</label>
                          <input type="datetime-local" value={calendarEndDateTime} onChange={(e) => setCalendarEndDateTime(e.target.value)}
                            className="w-full h-9 px-3 py-1.5 border border-hairline rounded-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-primary text-xs text-ink bg-canvas" />
                        </div>
                      </div>
                      <div className="mt-2">
                        <label className="block text-[11px] font-semibold text-ink-mute uppercase tracking-wider mb-1.5">Location / Room (Optional)</label>
                      <input type="text" value={calendarLocation} onChange={(e) => setCalendarLocation(e.target.value)} placeholder="e.g. Room 611"
                        className="w-full h-9 px-3 py-1.5 border border-hairline rounded-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-primary text-xs text-ink bg-canvas" />
                    </div>
                  </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-hairline-cool space-y-4">
            {showSchedulePicker && (
              <div className="animate-in fade-in slide-in-from-top-1 duration-200">
                <SchedulePicker 
                  scheduleDateTime={scheduleDateTime} 
                  setScheduleDateTime={setScheduleDateTime} 
                  show={showSchedulePicker}
                  onToggle={() => setShowSchedulePicker(false)}
                />
              </div>
            )}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-row items-center gap-2 w-full sm:w-auto">
                <button type="button" onClick={handleSaveDraft} disabled={submitting || uploading}
                  className="flex-1 sm:flex-none flex items-center justify-center py-2 px-3 sm:px-4 border border-hairline rounded-sm shadow-sm text-sm font-medium text-ink bg-canvas hover:bg-canvas-soft focus:outline-none transition-colors duration-150 cursor-pointer disabled:opacity-50 whitespace-nowrap">
                  <Save className="w-4 h-4 mr-1.5 shrink-0" />
                  <span className="truncate">{submitting ? 'Saving...' : announcementId ? 'Update Draft' : 'Save Draft'}</span>
                </button>
                {!showSchedulePicker ? (
                  <button type="button" 
                    onClick={() => { if (!announcementId) { toast.error('Please save the draft first.'); return; } setShowSchedulePicker(true); }}
                    className="flex-1 sm:flex-none flex items-center justify-center py-2 px-3 border border-hairline rounded-sm text-sm font-medium text-ink bg-canvas hover:bg-canvas-soft transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Clock className="w-4 h-4 mr-1.5 shrink-0" />
                    <span className="truncate">Schedule</span>
                  </button>
                ) : (
                  <button type="button" onClick={handleScheduleBroadcast} disabled={submitting}
                    className="flex-1 sm:flex-none flex items-center justify-center py-2 px-3 rounded-sm text-sm font-medium text-on-primary bg-primary hover:bg-primary-deep transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap">
                    <Clock className="w-4 h-4 mr-1.5 shrink-0" /> Confirm Schedule
                  </button>
                )}
              </div>
              <button type="submit" disabled={submitting || uploading}
                className="w-full sm:w-auto flex items-center justify-center py-2 px-6 border border-transparent rounded-sm shadow-sm text-sm font-medium text-on-primary bg-primary hover:bg-primary-deep focus:outline-none transition-colors duration-150 cursor-pointer disabled:opacity-50">
                <Send className="w-4 h-4 mr-2 shrink-0" />{submitting ? 'Dispatching...' : 'Broadcast Notice'}
              </button>
            </div>
          </div>
        </form>

        <PreviewPanel compiledMessage={getCompiledMessage} previewTab={previewTab} onTabChange={setPreviewTab} uploadedFiles={uploadedFiles} />
      </div>

      <ConfirmBroadcastModal show={showConfirmModal} platformCount={selectedPlatforms.length} submitting={submitting}
        onClose={() => setShowConfirmModal(false)} onConfirm={handleSendBroadcast} />
      <LibraryModal show={showLibraryModal} onClose={() => setShowLibraryModal(false)} onAttach={handleAttachFromLibrary}
        uploadedFiles={uploadedFiles} onPreview={handlePreview} />
      <LightboxPreviewModal previewFile={previewFile} previewUrl={previewUrl} previewLoading={previewLoading}
        previewTextContent={previewTextContent} previewTextError={previewTextError}
        onClose={() => { setPreviewFile(null); setPreviewUrl(null); }} />
      <AIDraftModal show={showAIModal} aiPrompt={aiPrompt} onPromptChange={setAiPrompt} aiDrafting={aiDrafting}
        generatedDraft={generatedDraft} onGenerate={handleGenerateAIDraft}
        onUseDraft={() => { setCustomText(generatedDraft.startsWith('<') ? generatedDraft : formatMessageToHtml(generatedDraft)); const firstLine = generatedDraft.split('\n')[0]; if (firstLine.startsWith('📢')) { const cleanTitle = firstLine.replace(/📢\s*\**\s*/, '').replace(/\**$/, '').trim(); if (cleanTitle) handleTitleChange(0, cleanTitle); } setShowAIModal(false); setAiPrompt(''); setGeneratedDraft(''); toast.success('Draft loaded into editor!'); }}
        onClose={() => { setShowAIModal(false); setAiPrompt(''); setGeneratedDraft(''); }} />
    </div>
  );
};

export default AnnouncementForm;
