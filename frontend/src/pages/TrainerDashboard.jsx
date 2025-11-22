import React, { useState, useEffect } from "react";
import { uploadResume, getTrainerProfile, updateTrainerProfile, deleteTrainerProfile } from "../api";
import gisulLogo from "../assets/gisul final logo yellow-01 2.webp";

export default function TrainerDashboard({ token, onLogout }) {
  const [profile, setProfile] = useState(null);
  const [file, setFile] = useState(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const [showProfile, setShowProfile] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editData, setEditData] = useState({
    name: "",
    phone: "",
    location: "",
    experience_years: "",
    current_company: "",
    companies: [],
    clients: [],
    skills: [],
    certifications: []
  });
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    loadProfile();
  }, []);

  async function loadProfile() {
    try {
      setLoading(true);
      const prof = await getTrainerProfile(token);
      setProfile(prof);
      if (prof) {
        setName(prof.name || "");
        setEmail(prof.email || "");
        // Initialize edit data
        setEditData({
          name: prof.name || "",
          phone: prof.phone || "",
          location: prof.location || "",
          experience_years: prof.experience_years || "",
          current_company: prof.current_company || "",
          companies: prof.companies || [],
          clients: prof.clients || [],
          skills: prof.skills || [],
          certifications: prof.certifications || []
        });
      }
    } catch (err) {
      console.error("Failed to load profile", err);
      setError("Failed to load profile. Please refresh the page.");
    } finally {
      setLoading(false);
    }
  }

  function startEdit() {
    if (profile) {
      setEditData({
        name: profile.name || "",
        phone: profile.phone || "",
        location: profile.location || "",
        experience_years: profile.experience_years || "",
        current_company: profile.current_company || "",
        companies: profile.companies || [],
        clients: profile.clients || [],
        skills: profile.skills || [],
        certifications: profile.certifications || []
      });
      setIsEditing(true);
      setError("");
      setSuccess("");
    }
  }

  function cancelEdit() {
    setIsEditing(false);
    setError("");
  }

  async function saveProfile() {
    try {
      setUpdating(true);
      setError("");
      setSuccess("");
      
      // Convert experience_years to number
      const updatePayload = {
        name: editData.name.trim() || undefined,
        phone: editData.phone.trim() || undefined,
        location: editData.location.trim() || undefined,
        experience_years: editData.experience_years ? parseFloat(editData.experience_years) : undefined,
        current_company: editData.current_company.trim() || undefined,
        companies: editData.companies.filter(c => c.trim()) || undefined,
        clients: editData.clients.filter(c => c.trim()) || undefined,
        skills: editData.skills.filter(s => s.trim()) || undefined,
        certifications: editData.certifications.filter(c => c.trim()) || undefined
      };
      
      // Remove undefined values
      Object.keys(updatePayload).forEach(key => 
        updatePayload[key] === undefined && delete updatePayload[key]
      );
      
      const res = await updateTrainerProfile(token, updatePayload);
      if (res.status === "success") {
        setSuccess("✅ Profile updated successfully!");
        setIsEditing(false);
        await loadProfile();
      } else {
        setError(res.detail || res.message || "Failed to update profile");
      }
    } catch (err) {
      setError(err.message || "Failed to update profile. Please try again.");
    } finally {
      setUpdating(false);
    }
  }

  function addToListField(field, value = "") {
    setEditData(prev => ({
      ...prev,
      [field]: [...(prev[field] || []), value]
    }));
  }

  function removeFromListField(field, index) {
    setEditData(prev => ({
      ...prev,
      [field]: prev[field].filter((_, i) => i !== index)
    }));
  }

  function updateListField(field, index, value) {
    setEditData(prev => {
      const newList = [...prev[field]];
      newList[index] = value;
      return { ...prev, [field]: newList };
    });
  }

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      const validTypes = ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png'];
      const fileExtension = '.' + droppedFile.name.split('.').pop().toLowerCase();
      if (validTypes.includes(fileExtension)) {
        setFile(droppedFile);
      } else {
        setError("Invalid file type. Please upload PDF, DOC, DOCX, JPG, PNG, or JPEG files.");
      }
    }
  };

  async function handleUpload(e) {
    e.preventDefault();
    if (!file) {
      setError("Please select a file");
      return;
    }
    if (!name || !name.trim()) {
      setError("Please enter your name");
      return;
    }
    if (!email || !email.trim()) {
      setError("Please enter your email");
      return;
    }

    setUploading(true);
    setError("");
    setSuccess("");

    try {
      const res = await uploadResume(token, file, name.trim(), email.trim());
      if (res.status === "success") {
        setSuccess("✅ Profile created and resume uploaded successfully! Your details have been processed and saved.");
        setFile(null);
        const fileInput = document.querySelector('input[type="file"]');
        if (fileInput) fileInput.value = '';
        
        if (res.profile) {
          setProfile(res.profile);
          setName(res.profile.name || name.trim());
          setEmail(res.profile.email || email.trim());
        }
        
        await loadProfile();
      } else {
        setError(res.detail || res.message || "Upload failed");
      }
    } catch (err) {
      let errorMessage = "Upload failed. Please try again.";
      
      if (err.response) {
        try {
          const errorData = await err.response.json();
          errorMessage = errorData.detail || errorData.message || errorMessage;
        } catch {
          errorMessage = err.message || errorMessage;
        }
      } else if (err.message) {
        errorMessage = err.message;
      }
      
      setError(errorMessage);
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteProfile() {
    if (!profile || !profile.email) return;
    const confirmed = window.confirm("Are you sure you want to delete your profile and uploaded details? This cannot be undone.");
    if (!confirmed) return;
    try {
      setError("");
      const res = await deleteTrainerProfile(token);
      if (res.status === "success") {
        setSuccess("✅ Your profile has been deleted. You can re-upload your details anytime.");
        setProfile(null);
        setShowProfile(false);
        setName("");
        setEmail("");
        setFile(null);
        await loadProfile();
      } else {
        setError(res.detail || res.message || "Failed to delete profile.");
      }
    } catch (e) {
      setError("Failed to delete profile. Please try again.");
    }
  }

  return (
    <div className="min-h-screen" style={{ backgroundColor: "#f5f5f7" }}>
      {/* Enhanced Navbar with Premium Design */}
      <header
        className="text-white px-4 sm:px-6 md:px-8 py-4 sm:py-5 relative shadow-xl backdrop-blur-md border-b border-white/10"
        style={{ 
          background: "linear-gradient(135deg, #6953a3 0%, #8b7bb8 50%, #6953a3 100%)",
          backgroundSize: "200% 200%",
          animation: "gradientShift 8s ease infinite"
        }}
      >
        {/* Animated background overlay */}
        <div className="absolute inset-0 bg-gradient-to-r from-purple-600/20 via-transparent to-purple-600/20 opacity-50"></div>
        
        <div className="relative z-10 flex items-center justify-between">
          {/* Logo and text on the left corner */}
          <div className="flex items-center gap-3 group">
            <div className="relative">
              <img 
                src={gisulLogo} 
                alt="GISUL Logo" 
                className="h-16 sm:h-20 md:h-24 lg:h-32 w-auto transition-all duration-300 group-hover:scale-110 group-hover:rotate-2 drop-shadow-lg"
              />
              <div className="absolute inset-0 bg-white/10 rounded-full blur-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
            </div>
            <div className="hidden md:block h-10 w-px bg-white/30 mx-3"></div>
            <div className="hidden md:flex flex-col">
              <span className="text-sm md:text-base text-white/90 font-semibold">GISUL</span>
              <span className="text-xs md:text-sm text-white/70">Trainer Portal</span>
            </div>
          </div>

          {/* Title in the center */}
          <div className="absolute left-1/2 transform -translate-x-1/2 text-center">
            <h1 className="text-base sm:text-xl md:text-2xl lg:text-3xl font-bold tracking-tight drop-shadow-lg">
              Trainer Dashboard
            </h1>
          </div>

          {/* Profile and Logout buttons on the right */}
          <div className="flex items-center gap-2 sm:gap-3 ml-auto z-10">
            {profile && profile.email && (
              <button
                onClick={() => setShowProfile(!showProfile)}
                className={`group flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg transition-all duration-200 relative ${
                  showProfile 
                    ? "bg-white/20 shadow-md" 
                    : "hover:bg-white/10 hover:scale-105"
                }`}
                title="View Profile"
              >
                <svg className="w-5 h-5 sm:w-6 sm:h-6 relative z-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                <span className="hidden sm:inline text-sm sm:text-base font-medium relative z-10">Profile</span>
                {showProfile && (
                  <span className="absolute -top-1 -right-1 w-3 h-3 bg-yellow-400 rounded-full border-2 border-purple-600 shadow-lg"></span>
                )}
              </button>
            )}
            
            {/* Enhanced Logout button */}
            <button
              onClick={onLogout}
              className="group relative px-4 sm:px-6 py-2.5 sm:py-3 rounded-xl font-semibold transition-all duration-300 shadow-lg hover:shadow-2xl hover:scale-105 active:scale-95 overflow-hidden flex items-center gap-2"
              style={{ 
                backgroundColor: "#f4e403", 
                color: "#000"
              }}
            >
              {/* Shine effect on hover */}
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-1000"></div>
              
              <svg className="w-4 h-4 sm:w-5 sm:h-5 relative z-10 transition-transform group-hover:rotate-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              <span className="hidden sm:inline relative z-10">Logout</span>
              <span className="sm:hidden relative z-10">Out</span>
              
              {/* Glow effect */}
              <div className="absolute inset-0 rounded-xl bg-yellow-400/50 blur-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 -z-10"></div>
            </button>
          </div>
        </div>

        {/* Bottom border glow */}
        <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent"></div>

        <style>{`
          @keyframes gradientShift {
            0%, 100% {
              background-position: 0% 50%;
            }
            50% {
              background-position: 100% 50%;
            }
          }
        `}</style>
      </header>

      <main className="p-4 sm:p-6 md:p-8 max-w-6xl mx-auto">
        {/* Welcome Section */}
        {profile && profile.name && (
          <div className="mb-6">
            <div className="bg-gradient-to-r from-purple-50 to-indigo-50 rounded-xl p-4 sm:p-6 border border-purple-100 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center shadow-lg">
                  <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </div>
                <div>
                  <p className="text-sm text-gray-600 font-medium">Welcome back,</p>
                  <p className="text-xl sm:text-2xl font-bold" style={{ color: "#6953a3" }}>
                    {profile.name}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {loading && (
          <div className="bg-white rounded-2xl shadow-lg p-12 mb-6 text-center border border-gray-100">
            <div className="animate-pulse flex flex-col items-center">
              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-purple-200 to-indigo-200 mb-4"></div>
              <p className="text-gray-600 font-medium">Loading your profile...</p>
            </div>
          </div>
        )}
        
        {/* Profile View */}
        {showProfile && !loading && profile && profile.email && (
          <div className="bg-white rounded-2xl shadow-xl p-6 sm:p-8 mb-6 border border-gray-100 animate-fade-in">
            {/* Back Button */}
            <button
              onClick={() => setShowProfile(false)}
              className="flex items-center gap-2 mb-6 text-gray-600 hover:text-gray-800 transition font-medium"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              <span>Back to Upload</span>
            </button>

            <div className="flex items-center justify-between mb-8">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center shadow-lg">
                  <svg className="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </div>
                <div>
                  <h2 className="text-2xl font-bold" style={{ color: "#6953a3" }}>
                    Your Profile Details
                  </h2>
                  <p className="text-sm text-gray-500 mt-1">Complete profile information</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {!isEditing && (
                  <>
                    <button
                      onClick={startEdit}
                      className="px-4 py-2 rounded-lg text-white shadow-md hover:opacity-90 transition font-medium text-sm"
                      style={{ backgroundColor: "#6953a3" }}
                      title="Edit Profile"
                    >
                      Edit Profile
                    </button>
                    <button
                      onClick={handleDeleteProfile}
                      className="px-4 py-2 rounded-lg text-white shadow-md hover:opacity-90 transition font-medium text-sm"
                      style={{ backgroundColor: "#e11d48" }}
                      title="Delete Profile"
                    >
                      Delete Profile
                    </button>
                  </>
                )}
                {isEditing && (
                  <>
                    <button
                      onClick={saveProfile}
                      disabled={updating}
                      className="px-4 py-2 rounded-lg text-white shadow-md hover:opacity-90 transition font-medium text-sm disabled:opacity-50"
                      style={{ backgroundColor: "#10b981" }}
                    >
                      {updating ? "Saving..." : "Save Changes"}
                    </button>
                    <button
                      onClick={cancelEdit}
                      disabled={updating}
                      className="px-4 py-2 rounded-lg bg-gray-200 text-gray-800 shadow-md hover:opacity-90 transition font-medium text-sm disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Success/Error Messages */}
            {success && (
              <div className="mb-6 p-4 bg-gradient-to-r from-green-50 to-emerald-50 border-l-4 border-green-500 rounded-r-lg shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-green-500 flex items-center justify-center flex-shrink-0">
                    <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                    </svg>
                  </div>
                  <div>
                    <p className="font-bold mb-1 text-green-800">Success!</p>
                    <p className="text-sm text-green-700">{success}</p>
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div className="mb-6 p-4 bg-gradient-to-r from-red-50 to-pink-50 border-l-4 border-red-500 rounded-r-lg shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-red-500 flex items-center justify-center flex-shrink-0">
                    <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                    </svg>
                  </div>
                  <div>
                    <p className="font-bold mb-1 text-red-800">Error</p>
                    <p className="text-sm text-red-700">{error}</p>
                  </div>
                </div>
              </div>
            )}
            
            {/* Profile Fields - View Mode */}
            {!isEditing && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                {profile.name && (
                  <div className="bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl p-4 border border-purple-100">
                    <div className="flex items-center gap-2 mb-2">
                      <svg className="w-5 h-5" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                      <span className="text-sm font-semibold text-gray-600">Full Name</span>
                    </div>
                    <p className="text-lg font-semibold text-gray-800">{profile.name}</p>
                  </div>
                )}
                {profile.email && (
                  <div className="bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl p-4 border border-purple-100">
                    <div className="flex items-center gap-2 mb-2">
                      <svg className="w-5 h-5" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                      <span className="text-sm font-semibold text-gray-600">Email</span>
                    </div>
                    <p className="text-lg font-semibold text-gray-800 break-words">{profile.email}</p>
                  </div>
                )}
                {profile.phone && (
                  <div className="bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl p-4 border border-purple-100">
                    <div className="flex items-center gap-2 mb-2">
                      <svg className="w-5 h-5" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                      </svg>
                      <span className="text-sm font-semibold text-gray-600">Phone</span>
                    </div>
                    <p className="text-lg font-semibold text-gray-800">{profile.phone}</p>
                  </div>
                )}
                {profile.location && (
                  <div className="bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl p-4 border border-purple-100">
                    <div className="flex items-center gap-2 mb-2">
                      <svg className="w-5 h-5" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      <span className="text-sm font-semibold text-gray-600">Location</span>
                    </div>
                    <p className="text-lg font-semibold text-gray-800">{profile.location}</p>
                  </div>
                )}
                {profile.experience_years && (
                  <div className="bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl p-4 border border-purple-100">
                    <div className="flex items-center gap-2 mb-2">
                      <svg className="w-5 h-5" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span className="text-sm font-semibold text-gray-600">Experience</span>
                    </div>
                    <p className="text-lg font-semibold text-gray-800">{profile.experience_years} {profile.experience_years === 1 ? 'year' : 'years'}</p>
                  </div>
                )}
                {profile.current_company && (
                  <div className="bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl p-4 border border-purple-100">
                    <div className="flex items-center gap-2 mb-2">
                      <svg className="w-5 h-5" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                      </svg>
                      <span className="text-sm font-semibold text-gray-600">Current Company</span>
                    </div>
                    <p className="text-lg font-semibold text-gray-800">{profile.current_company}</p>
                  </div>
                )}
              </div>
            )}

            {/* Profile Fields - Edit Mode */}
            {isEditing && (
              <div className="space-y-6 mb-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold mb-2 text-gray-700">Full Name</label>
                    <input
                      type="text"
                      value={editData.name}
                      onChange={(e) => setEditData(prev => ({ ...prev, name: e.target.value }))}
                      className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:border-transparent"
                      style={{ focusRingColor: "#6953a3" }}
                      placeholder="Enter your full name"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-2 text-gray-700">Phone</label>
                    <input
                      type="tel"
                      value={editData.phone}
                      onChange={(e) => setEditData(prev => ({ ...prev, phone: e.target.value }))}
                      className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:border-transparent"
                      style={{ focusRingColor: "#6953a3" }}
                      placeholder="Enter your phone number"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-2 text-gray-700">Location</label>
                    <input
                      type="text"
                      value={editData.location}
                      onChange={(e) => setEditData(prev => ({ ...prev, location: e.target.value }))}
                      className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:border-transparent"
                      style={{ focusRingColor: "#6953a3" }}
                      placeholder="Enter your location"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-2 text-gray-700">Experience (Years)</label>
                    <input
                      type="number"
                      value={editData.experience_years}
                      onChange={(e) => setEditData(prev => ({ ...prev, experience_years: e.target.value }))}
                      className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:border-transparent"
                      style={{ focusRingColor: "#6953a3" }}
                      placeholder="Enter years of experience"
                      min="0"
                      step="0.5"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-2 text-gray-700">Current Company</label>
                    <input
                      type="text"
                      value={editData.current_company}
                      onChange={(e) => setEditData(prev => ({ ...prev, current_company: e.target.value }))}
                      className="w-full px-4 py-2.5 border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:border-transparent"
                      style={{ focusRingColor: "#6953a3" }}
                      placeholder="Enter your current company"
                    />
                  </div>
                </div>

                {/* Companies Worked */}
                <div>
                  <label className="block text-sm font-bold mb-2 text-gray-700">Companies Worked</label>
                  <div className="space-y-2">
                    {editData.companies.map((company, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={company}
                          onChange={(e) => updateListField('companies', idx, e.target.value)}
                          className="flex-1 px-4 py-2.5 border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:border-transparent"
                          style={{ focusRingColor: "#6953a3" }}
                          placeholder="Company name"
                        />
                        <button
                          type="button"
                          onClick={() => removeFromListField('companies', idx)}
                          className="px-4 py-2.5 bg-red-500 text-white rounded-xl hover:bg-red-600 transition"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => addToListField('companies', '')}
                      className="px-4 py-2 bg-gray-200 text-gray-800 rounded-xl hover:bg-gray-300 transition text-sm font-medium"
                    >
                      + Add Company
                    </button>
                  </div>
                </div>

                {/* Clients */}
                <div>
                  <label className="block text-sm font-bold mb-2 text-gray-700">Clients</label>
                  <div className="space-y-2">
                    {editData.clients.map((client, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={client}
                          onChange={(e) => updateListField('clients', idx, e.target.value)}
                          className="flex-1 px-4 py-2.5 border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:border-transparent"
                          style={{ focusRingColor: "#6953a3" }}
                          placeholder="Client name"
                        />
                        <button
                          type="button"
                          onClick={() => removeFromListField('clients', idx)}
                          className="px-4 py-2.5 bg-red-500 text-white rounded-xl hover:bg-red-600 transition"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => addToListField('clients', '')}
                      className="px-4 py-2 bg-gray-200 text-gray-800 rounded-xl hover:bg-gray-300 transition text-sm font-medium"
                    >
                      + Add Client
                    </button>
                  </div>
                </div>

                {/* Skills */}
                <div>
                  <label className="block text-sm font-bold mb-2 text-gray-700">Skills</label>
                  <div className="space-y-2">
                    {editData.skills.map((skill, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={skill}
                          onChange={(e) => updateListField('skills', idx, e.target.value)}
                          className="flex-1 px-4 py-2.5 border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:border-transparent"
                          style={{ focusRingColor: "#6953a3" }}
                          placeholder="Skill name"
                        />
                        <button
                          type="button"
                          onClick={() => removeFromListField('skills', idx)}
                          className="px-4 py-2.5 bg-red-500 text-white rounded-xl hover:bg-red-600 transition"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => addToListField('skills', '')}
                      className="px-4 py-2 bg-gray-200 text-gray-800 rounded-xl hover:bg-gray-300 transition text-sm font-medium"
                    >
                      + Add Skill
                    </button>
                  </div>
                </div>

                {/* Certifications */}
                <div>
                  <label className="block text-sm font-bold mb-2 text-gray-700">Certifications</label>
                  <div className="space-y-2">
                    {editData.certifications.map((cert, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={cert}
                          onChange={(e) => updateListField('certifications', idx, e.target.value)}
                          className="flex-1 px-4 py-2.5 border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:border-transparent"
                          style={{ focusRingColor: "#6953a3" }}
                          placeholder="Certification name"
                        />
                        <button
                          type="button"
                          onClick={() => removeFromListField('certifications', idx)}
                          className="px-4 py-2.5 bg-red-500 text-white rounded-xl hover:bg-red-600 transition"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => addToListField('certifications', '')}
                      className="px-4 py-2 bg-gray-200 text-gray-800 rounded-xl hover:bg-gray-300 transition text-sm font-medium"
                    >
                      + Add Certification
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Companies and Clients Display - View Mode */}
            {!isEditing && (
              <>
                {profile.companies && profile.companies.length > 0 && (
                  <div className="mb-6 bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl p-6 border border-purple-100">
                    <div className="flex items-center gap-2 mb-4">
                      <svg className="w-6 h-6" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                      </svg>
                      <h3 className="text-lg font-bold" style={{ color: "#6953a3" }}>Companies Worked</h3>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {profile.companies.map((company, idx) => (
                        <span 
                          key={idx} 
                          className="px-4 py-2 rounded-lg text-sm font-semibold shadow-sm bg-white border border-purple-200 text-gray-800"
                        >
                          {company}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {profile.clients && profile.clients.length > 0 && (
                  <div className="mb-6 bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl p-6 border border-purple-100">
                    <div className="flex items-center gap-2 mb-4">
                      <svg className="w-6 h-6" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                      </svg>
                      <h3 className="text-lg font-bold" style={{ color: "#6953a3" }}>Clients</h3>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {profile.clients.map((client, idx) => (
                        <span 
                          key={idx} 
                          className="px-4 py-2 rounded-lg text-sm font-semibold shadow-sm bg-white border border-purple-200 text-gray-800"
                        >
                          {client}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {profile.skills && profile.skills.length > 0 && (
              <div className="mb-6 bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl p-6 border border-purple-100">
                <div className="flex items-center gap-2 mb-4">
                  <svg className="w-6 h-6" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                  </svg>
                  <h3 className="text-lg font-bold" style={{ color: "#6953a3" }}>Skills</h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  {profile.skills.map((skill, idx) => (
                    <span 
                      key={idx} 
                      className="px-4 py-2 rounded-lg text-sm font-semibold shadow-sm hover:scale-105 transition-transform"
                      style={{ backgroundColor: "#6953a3", color: "#ffffff" }}
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {profile.education && (
              <div className="mb-6 bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl p-6 border border-purple-100">
                <div className="flex items-center gap-2 mb-4">
                  <svg className="w-6 h-6" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 14l9-5-9-5-9 5 9 5z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 14l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z" />
                  </svg>
                  <h3 className="text-lg font-bold" style={{ color: "#6953a3" }}>Education</h3>
                </div>
                <div className="text-gray-800">
                  {typeof profile.education === 'string' ? (
                    <p className="text-base font-medium">{profile.education}</p>
                  ) : Array.isArray(profile.education) ? (
                    <div className="space-y-3">
                      {profile.education.map((edu, idx) => (
                        <div key={idx} className="bg-white rounded-lg p-3 shadow-sm">
                          {typeof edu === 'string' ? (
                            <p className="text-base font-medium">{edu}</p>
                          ) : (
                            <div>
                              {edu.degree && <span className="font-semibold text-base">{edu.degree}</span>}
                              {edu.institution && <span className="ml-2 text-gray-600">from {edu.institution}</span>}
                              {edu.duration && <span className="ml-2 text-sm text-gray-500">({edu.duration})</span>}
                              {edu.CGPA && <span className="ml-2 text-sm text-gray-600">- CGPA: {edu.CGPA}</span>}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : typeof profile.education === 'object' ? (
                    <div className="bg-white rounded-lg p-3 shadow-sm">
                      {profile.education.degree && <span className="font-semibold text-base">{profile.education.degree}</span>}
                      {profile.education.institution && <span className="ml-2 text-gray-600">from {profile.education.institution}</span>}
                      {profile.education.duration && <span className="ml-2 text-sm text-gray-500">({profile.education.duration})</span>}
                      {profile.education.CGPA && <span className="ml-2 text-sm text-gray-600">- CGPA: {profile.education.CGPA}</span>}
                    </div>
                  ) : (
                    <p className="text-base">{String(profile.education)}</p>
                  )}
                </div>
              </div>
            )}

            {profile.certifications && profile.certifications.length > 0 && (
              <div className="bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl p-6 border border-purple-100">
                <div className="flex items-center gap-2 mb-4">
                  <svg className="w-6 h-6" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
                  </svg>
                  <h3 className="text-lg font-bold" style={{ color: "#6953a3" }}>Certifications</h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  {profile.certifications.map((cert, idx) => (
                    <span 
                      key={idx} 
                      className="px-4 py-2 rounded-lg text-sm font-semibold shadow-sm hover:scale-105 transition-transform"
                      style={{ backgroundColor: "#f4e403", color: "#000" }}
                    >
                      {cert}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {(!profile.skills || profile.skills.length === 0) && !profile.experience_years && !profile.education && (!profile.certifications || profile.certifications.length === 0) && (
              <div className="text-center py-12 bg-gray-50 rounded-xl">
                <svg className="w-16 h-16 mx-auto mb-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <p className="text-gray-600 font-medium">Profile details are being processed</p>
                <p className="text-sm text-gray-500 mt-1">Please wait a moment or refresh the page</p>
              </div>
            )}
          </div>
        )}

        {/* Upload Form */}
        {!showProfile && (
          <>
            <div className="bg-white rounded-2xl shadow-xl p-6 sm:p-8 mb-6 border border-gray-100">
              {/* Header */}
              <div className="flex items-center gap-4 mb-2">
                <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center shadow-lg">
                  <svg className="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                </div>
                <div>
                  <h2 className="text-2xl font-bold" style={{ color: "#6953a3" }}>
                    Upload Resume
                  </h2>
                  <p className="text-sm text-gray-500 mt-1">PDF, DOC, DOCX, JPG, PNG, JPEG (OCR supported)</p>
                </div>
              </div>
              
              <p className="text-gray-600 mb-8 text-sm leading-relaxed">
                Upload your resume and our AI will automatically extract your skills, experience, and other details to create your trainer profile.
              </p>

              {/* Success Message */}
              {success && (
                <div className="mb-6 p-4 bg-gradient-to-r from-green-50 to-emerald-50 border-l-4 border-green-500 rounded-r-lg shadow-sm">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full bg-green-500 flex items-center justify-center flex-shrink-0">
                      <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-bold mb-1 text-green-800">Success!</p>
                      <p className="text-sm text-green-700">{success}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Error Message */}
              {error && (
                <div className="mb-6 p-4 bg-gradient-to-r from-red-50 to-pink-50 border-l-4 border-red-500 rounded-r-lg shadow-sm">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-full bg-red-500 flex items-center justify-center flex-shrink-0">
                      <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-bold mb-1 text-red-800">Error</p>
                      <p className="text-sm text-red-700">{error}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Upload Form */}
              <form onSubmit={handleUpload} className="space-y-6">
                {/* Name and Email Fields */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-bold mb-3 text-gray-700 flex items-center gap-2">
                      <svg className="w-5 h-5" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                      Full Name <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Enter your full name"
                        className="w-full pl-12 pr-4 py-3.5 border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:border-transparent transition-all text-base"
                        style={{ focusRingColor: "#6953a3", borderColor: "#d1d5db" }}
                        onFocus={(e) => e.target.style.borderColor = "#6953a3"}
                        onBlur={(e) => e.target.style.borderColor = "#d1d5db"}
                        disabled={uploading}
                        required
                      />
                      <svg className="absolute left-4 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-bold mb-3 text-gray-700 flex items-center gap-2">
                      <svg className="w-5 h-5" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                      Email Address <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter your email address"
                        className="w-full pl-12 pr-4 py-3.5 border-2 border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:border-transparent transition-all text-base"
                        style={{ focusRingColor: "#6953a3", borderColor: "#d1d5db" }}
                        onFocus={(e) => e.target.style.borderColor = "#6953a3"}
                        onBlur={(e) => e.target.style.borderColor = "#d1d5db"}
                        disabled={uploading}
                        required
                      />
                      <svg className="absolute left-4 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                    </div>
                  </div>
                </div>

                {/* File Upload Area */}
                <div>
                  <label className="block text-sm font-bold mb-3 text-gray-700 flex items-center gap-2">
                    <svg className="w-5 h-5" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Resume File <span className="text-red-500">*</span>
                  </label>
                  
                  {/* Drag and Drop Area */}
                  <div
                    onDragEnter={handleDrag}
                    onDragLeave={handleDrag}
                    onDragOver={handleDrag}
                    onDrop={handleDrop}
                    className={`relative border-2 border-dashed rounded-xl p-8 text-center transition-all ${
                      dragActive 
                        ? "border-purple-500 bg-purple-50" 
                        : file 
                          ? "border-green-500 bg-green-50" 
                          : "border-gray-300 bg-gray-50 hover:border-purple-400 hover:bg-purple-50/30"
                    }`}
                  >
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                      onChange={(e) => setFile(e.target.files[0])}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      disabled={uploading}
                      required={!file}
                    />
                    <div className="flex flex-col items-center">
                      {file ? (
                        <>
                          <div className="w-16 h-16 rounded-full bg-green-500 flex items-center justify-center mb-4 shadow-lg">
                            <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                          </div>
                          <p className="text-lg font-semibold text-gray-800 mb-1">{file.name}</p>
                          <p className="text-sm text-gray-600 mb-3">
                            {(file.size / 1024 / 1024).toFixed(2)} MB
                          </p>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFile(null);
                              const fileInput = document.querySelector('input[type="file"]');
                              if (fileInput) fileInput.value = '';
                            }}
                            className="px-4 py-2 rounded-lg bg-red-500 text-white text-sm font-medium hover:bg-red-600 transition"
                          >
                            Remove File
                          </button>
                        </>
                      ) : (
                        <>
                          <div className="w-16 h-16 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center mb-4 shadow-lg">
                            <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                            </svg>
                          </div>
                          <p className="text-lg font-semibold text-gray-700 mb-2">
                            Drop your resume here or click to browse
                          </p>
                          <p className="text-sm text-gray-500">
                            Supported formats: PDF, DOC, DOCX, JPG, PNG, JPEG
                          </p>
                          <p className="text-xs text-gray-400 mt-2">
                            Images will be processed using OCR
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={uploading || !file || !name.trim() || !email.trim()}
                  className="w-full px-6 py-4 rounded-xl text-white font-bold text-lg transition-all duration-300 transform hover:scale-[1.02] hover:shadow-xl active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none disabled:hover:shadow-md shadow-lg flex items-center justify-center gap-3"
                  style={{ backgroundColor: "#6953a3" }}
                >
                  {uploading ? (
                    <>
                      <svg className="animate-spin h-6 w-6 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      <span>Uploading and Processing...</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                      </svg>
                      <span>Upload Resume</span>
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Success Info Card */}
            {success && !loading && profile && (
              <div className="bg-gradient-to-r from-purple-50 via-indigo-50 to-blue-50 border-l-4 rounded-r-xl p-6 mb-6 shadow-lg" style={{ borderLeftColor: "#6953a3" }}>
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center flex-shrink-0 shadow-lg">
                    <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="font-bold text-lg mb-2" style={{ color: "#6953a3" }}>What's Next?</h3>
                    <p className="text-gray-700 text-sm leading-relaxed">
                      Your profile has been successfully created and is now active in our system. 
                      You will be automatically notified via email when training opportunities matching your skills and experience become available.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

      </main>

      <style>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        
        .animate-fade-in {
          animation: fadeIn 0.3s ease-out;
        }
      `}</style>
    </div>
  );
}
