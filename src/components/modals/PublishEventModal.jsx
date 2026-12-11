// src/components/modals/PublishEventModal.jsx
import React, { useState, useEffect } from 'react';
import {
  FiX,
  FiCalendar,
  FiMapPin,
  FiUser,
  FiAlertCircle,
  FiUsers,
  FiEdit2,
  FiPlus,
  FiSave,
} from 'react-icons/fi';
import toast from 'react-hot-toast';

// ============================================================
// AUDIENCE OPTIONS
// ============================================================
const AUDIENCE_OPTIONS = [
  { value: 'all', label: 'Everyone (Parents, Students & Teachers)' },
  { value: 'parents', label: 'Parents Only' },
  { value: 'students', label: 'Students Only' },
  { value: 'teachers', label: 'Teachers Only' },
  { value: 'parents_teachers', label: 'Parents & Teachers' },
];

const AUDIENCE_HINTS = {
  all: 'Everyone in the school will see this event in their portal.',
  parents: 'Only parents/guardians will see this event.',
  students: 'Only students will see this event.',
  teachers: 'Only teachers will see this event.',
  parents_teachers: 'Parents and teachers will see this event. Students will not.',
};

// Empty form factory
const EMPTY_FORM = {
  title: '',
  description: '',
  date: '',
  venue: '',
  organizer: '',
  targetAudience: 'all',
};

const PublishEventModal = ({
  isOpen,
  onClose,
  onSave,
  userRole,
  userName,
  initialData = null,
}) => {
  const isAdmin = userRole === 'admin';
  const isEditing = !!initialData;

  const [formData, setFormData] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});

  // Auto-fill organizer when userName becomes available (create mode only)
  useEffect(() => {
    if (userName && !isEditing) {
      setFormData((prev) => (prev.organizer ? prev : { ...prev, organizer: userName }));
    }
  }, [userName, isEditing]);

  // Reset / hydrate form when the modal opens
  useEffect(() => {
    if (!isOpen) return;

    if (initialData) {
      // Edit mode: hydrate from the selected event
      setFormData({
        title: initialData.title || '',
        description: initialData.description || '',
        date: initialData.date
          ? String(initialData.date).slice(0, 10)
          : '',
        venue: initialData.venue || '',
        organizer: initialData.organizer || userName || '',
        targetAudience: initialData.targetAudience || 'all',
      });
    } else {
      // Create mode: blank form with today's date + organizer default
      setFormData({
        ...EMPTY_FORM,
        date: new Date().toISOString().split('T')[0],
        organizer: userName || '',
      });
    }
    setErrors({});
  }, [isOpen, initialData, userName]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const validate = () => {
    const newErrors = {};
    if (!formData.title.trim()) newErrors.title = 'Title is required';
    if (!formData.description.trim()) newErrors.description = 'Description is required';
    if (!formData.date) newErrors.date = 'Date is required';
    if (!formData.targetAudience) newErrors.targetAudience = 'Please select an audience';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!isAdmin) {
      toast.error('Only administrators can publish events');
      return;
    }

    if (!validate()) {
      toast.error('Please fill in all required fields');
      return;
    }

    setLoading(true);
    try {
      await onSave(formData);
      // Parent closes the modal after a successful save.
    } catch (error) {
      console.error('Error in modal submit:', error);
      toast.error(isEditing ? 'Failed to update event' : 'Failed to publish event');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  // Text helpers
  const headerTitle = isEditing ? 'Edit Event' : 'Publish New Event';
  const submitLabel = isEditing ? 'Update Event' : 'Publish Event';
  const submittingLabel = isEditing ? 'Updating…' : 'Publishing…';
  const HeaderIcon = isEditing ? FiEdit2 : FiPlus;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-6 py-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${
              isEditing ? 'bg-blue-50 text-blue-600' : 'bg-green-50 text-green-600'
            }`}>
              <HeaderIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-gray-800 leading-tight">{headerTitle}</h2>
              <p className="text-xs text-gray-500">
                {isEditing
                  ? 'Update the details below and save your changes.'
                  : 'Share an announcement with the school community.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-full p-1.5 transition-colors"
            disabled={loading}
            title="Close"
          >
            <FiX className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-6 space-y-4 overflow-y-auto flex-1">
            {/* Title */}
            <div>
              <label className="block text-gray-700 font-medium text-sm mb-1">
                Title <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="title"
                value={formData.title}
                onChange={handleChange}
                placeholder="Enter event title"
                className={`w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                  errors.title ? 'border-red-500' : 'border-gray-300'
                }`}
                disabled={loading || !isAdmin}
              />
              {errors.title && (
                <p className="text-red-500 text-xs mt-1">{errors.title}</p>
              )}
            </div>

            {/* Target Audience */}
            <div>
              <label className="block text-gray-700 font-medium text-sm mb-1">
                Who should see this event? <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <FiUsers className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
                <select
                  name="targetAudience"
                  value={formData.targetAudience}
                  onChange={handleChange}
                  className={`w-full pl-10 pr-8 py-2 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none ${
                    errors.targetAudience ? 'border-red-500' : 'border-gray-300'
                  }`}
                  disabled={loading || !isAdmin}
                >
                  {AUDIENCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">
                  ▾
                </span>
              </div>
              {errors.targetAudience && (
                <p className="text-red-500 text-xs mt-1">{errors.targetAudience}</p>
              )}
              <p className="text-xs text-gray-500 mt-1">
                {AUDIENCE_HINTS[formData.targetAudience] || AUDIENCE_HINTS.all}
              </p>
            </div>

            {/* Description */}
            <div>
              <label className="block text-gray-700 font-medium text-sm mb-1">
                Description <span className="text-red-500">*</span>
              </label>
              <textarea
                name="description"
                value={formData.description}
                onChange={handleChange}
                placeholder="Describe the event..."
                rows="4"
                className={`w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                  errors.description ? 'border-red-500' : 'border-gray-300'
                }`}
                disabled={loading || !isAdmin}
              />
              {errors.description && (
                <p className="text-red-500 text-xs mt-1">{errors.description}</p>
              )}
            </div>

            {/* Date */}
            <div>
              <label className="block text-gray-700 font-medium text-sm mb-1">
                Date <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <FiCalendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
                <input
                  type="date"
                  name="date"
                  value={formData.date}
                  onChange={handleChange}
                  className={`w-full pl-10 pr-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    errors.date ? 'border-red-500' : 'border-gray-300'
                  }`}
                  disabled={loading || !isAdmin}
                />
              </div>
              {errors.date && (
                <p className="text-red-500 text-xs mt-1">{errors.date}</p>
              )}
            </div>

            {/* Venue */}
            <div>
              <label className="block text-gray-700 font-medium text-sm mb-1">Venue</label>
              <div className="relative">
                <FiMapPin className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  name="venue"
                  value={formData.venue}
                  onChange={handleChange}
                  placeholder="Event venue (optional)"
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  disabled={loading || !isAdmin}
                />
              </div>
            </div>

            {/* Organizer */}
            <div>
              <label className="block text-gray-700 font-medium text-sm mb-1">Organizer</label>
              <div className="relative">
                <FiUser className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  name="organizer"
                  value={formData.organizer}
                  onChange={handleChange}
                  placeholder="Organizer name"
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  disabled={loading || !isAdmin}
                />
              </div>
            </div>

            {/* Permission warning (non-admin) */}
            {!isAdmin && (
              <div className="bg-yellow-50 border-l-4 border-yellow-400 rounded-lg p-3">
                <div className="flex items-start">
                  <FiAlertCircle className="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
                  <div className="ml-3 text-sm text-yellow-800">
                    <p className="font-semibold">Admin Access Required</p>
                    <p>Only administrators can publish events. Please contact an admin.</p>
                    <p className="text-xs mt-1">
                      Your role: <strong>{userRole || 'teacher'}</strong>
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer actions */}
          <div className="px-6 py-4 border-t bg-gray-50 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium"
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`flex-1 px-4 py-2.5 rounded-lg text-white font-medium transition-colors flex items-center justify-center gap-2 ${
                isEditing
                  ? 'bg-blue-600 hover:bg-blue-700'
                  : 'bg-green-600 hover:bg-green-700'
              } ${loading || !isAdmin ? 'opacity-50 cursor-not-allowed' : ''}`}
              disabled={loading || !isAdmin}
            >
              {loading ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
                  {submittingLabel}
                </>
              ) : (
                <>
                  <FiSave className="w-4 h-4" />
                  {submitLabel}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default PublishEventModal;