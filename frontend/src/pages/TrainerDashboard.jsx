import React, { useState, useEffect } from "react";
import { uploadResume, getTrainerProfile, deleteTrainerProfile } from "../api";
import gisulLogo from "../assets/gisul final logo yellow-01 2.png";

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
      }
    } catch (err) {
      console.error("Failed to load profile", err);
      setError("Failed to load profile. Please refresh the page.");
    } finally {
      setLoading(false);
    }
  }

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
    <div className="min-h-screen" style={{ backgroundColor: "#f9f9f9" }}>
      <header
        className="text-white px-6 py-4 flex items-center shadow-lg relative"
        style={{ backgroundColor: "#6953a3" }}
      >
        <div className="flex items-center gap-3">
          <img 
            src={gisulLogo} 
            alt="GISUL Logo" 
            className="h-32 w-auto"
          />
        </div>
        <div className="absolute left-1/2 transform -translate-x-1/2">
          <h1 className="text-2xl font-semibold">Trainer Dashboard</h1>
        </div>
        <div className="flex items-center gap-3 ml-auto">
          {profile && profile.email && (
            <button
              onClick={() => setShowProfile(!showProfile)}
              className="p-2 rounded-lg transition hover:bg-white/20 relative"
              title="View Profile"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              {showProfile && (
                <span className="absolute top-0 right-0 w-2 h-2 bg-yellow-400 rounded-full"></span>
              )}
            </button>
          )}
          <button
            onClick={onLogout}
            className="px-4 py-2 rounded-md font-semibold transition hover:opacity-90 shadow-sm"
            style={{ backgroundColor: "#f4e403", color: "#000" }}
          >
            Logout
          </button>
        </div>
      </header>

      <main className="p-6 max-w-5xl mx-auto">
        {}
        {profile && profile.name && (
          <div className="mb-6">
            <p className="text-lg text-gray-700 font-medium">
              Welcome, <span className="font-semibold" style={{ color: "#6953a3" }}>{profile.name}</span>
            </p>
          </div>
        )}
        {loading && (
          <div className="bg-white rounded-xl shadow-md p-8 mb-6 text-center">
            <div className="animate-pulse flex flex-col items-center">
              <div className="w-12 h-12 rounded-full bg-gray-200 mb-4"></div>
            <p className="text-gray-600">Loading profile...</p>
            </div>
          </div>
        )}
        
        {}
        {showProfile && !loading && profile && profile.email && (
          <div className="bg-white rounded-xl shadow-md p-6 mb-6 border border-gray-100">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: "#6953a3" }}>
                  <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                </div>
                <div>
                  <h2 className="text-xl font-semibold" style={{ color: "#6953a3" }}>
                    Your Profile Details
                  </h2>
                  <p className="text-sm text-gray-500">Your extracted profile information</p>
                </div>
              </div>
            <div className="flex items-center gap-2">
            <button
                onClick={handleDeleteProfile}
                className="px-3 py-2 rounded-lg text-white shadow-sm hover:opacity-90"
                style={{ backgroundColor: "#e11d48" }}
                title="Delete Profile"
              >
                Delete
            </button>
              <button
                onClick={() => setShowProfile(false)}
                className="p-2 rounded-lg hover:bg-gray-100 transition"
                title="Close Profile"
              >
                <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
              </button>
              </div>
            </div>
            <div className="space-y-4">
              {profile.name && (
                <div className="flex items-start p-3 bg-gray-50 rounded-lg">
                  <span className="font-semibold min-w-[140px] text-gray-700">Name:</span>
                  <span className="text-gray-800 font-medium">{profile.name}</span>
                </div>
              )}
              {profile.email && (
                <div className="flex items-start p-3 bg-gray-50 rounded-lg">
                  <span className="font-semibold min-w-[140px] text-gray-700">Email:</span>
                  <span className="text-gray-800">{profile.email}</span>
                </div>
              )}
              {profile.skills && profile.skills.length > 0 && (
                <div className="p-3 bg-gray-50 rounded-lg">
                  <span className="font-semibold text-gray-700 block mb-2">Skills:</span>
                  <div className="flex flex-wrap gap-2">
                    {profile.skills.map((skill, idx) => (
                      <span 
                        key={idx} 
                        className="px-3 py-1 rounded-lg text-sm font-medium shadow-sm"
                        style={{ backgroundColor: "#6953a3", color: "#ffffff" }}
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {profile.experience_years && (
                <div className="flex items-start p-3 bg-gray-50 rounded-lg">
                  <span className="font-semibold min-w-[140px] text-gray-700">Experience:</span>
                  <span className="text-gray-800 font-medium">{profile.experience_years} {profile.experience_years === 1 ? 'year' : 'years'}</span>
                </div>
              )}
              {profile.education && (
                <div className="p-3 bg-gray-50 rounded-lg">
                  <span className="font-semibold text-gray-700 block mb-2">Education:</span>
                  <div className="text-gray-800">
                    {typeof profile.education === 'string' ? (
                      <span>{profile.education}</span>
                    ) : Array.isArray(profile.education) ? (
                      <div className="space-y-2">
                        {profile.education.map((edu, idx) => (
                          <div key={idx} className="text-sm">
                            {typeof edu === 'string' ? (
                              <span>{edu}</span>
                            ) : (
                              <div>
                                {edu.degree && <span className="font-medium">{edu.degree}</span>}
                                {edu.institution && <span className="ml-2">from {edu.institution}</span>}
                                {edu.duration && <span className="ml-2 text-gray-600">({edu.duration})</span>}
                                {edu.CGPA && <span className="ml-2 text-gray-600">- CGPA: {edu.CGPA}</span>}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : typeof profile.education === 'object' ? (
                      <div className="text-sm">
                        {profile.education.degree && <span className="font-medium">{profile.education.degree}</span>}
                        {profile.education.institution && <span className="ml-2">from {profile.education.institution}</span>}
                        {profile.education.duration && <span className="ml-2 text-gray-600">({profile.education.duration})</span>}
                        {profile.education.CGPA && <span className="ml-2 text-gray-600">- CGPA: {profile.education.CGPA}</span>}
                      </div>
                    ) : (
                      <span>{String(profile.education)}</span>
                    )}
                  </div>
                </div>
              )}
              {profile.certifications && profile.certifications.length > 0 && (
                <div className="p-3 bg-gray-50 rounded-lg">
                  <span className="font-semibold text-gray-700 block mb-2">Certifications:</span>
                  <div className="flex flex-wrap gap-2">
                    {profile.certifications.map((cert, idx) => (
                      <span 
                        key={idx} 
                        className="px-3 py-1 rounded-lg text-sm font-medium shadow-sm"
                        style={{ backgroundColor: "#f4e403", color: "#000" }}
                      >
                        {cert}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {(!profile.skills || profile.skills.length === 0) && !profile.experience_years && !profile.education && (!profile.certifications || profile.certifications.length === 0) && (
                <div className="text-center text-gray-500 py-8 bg-gray-50 rounded-lg">
                  <svg className="w-12 h-12 mx-auto mb-3 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p className="text-sm">Profile details are being processed. Please wait a moment or refresh the page.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {}
        {!showProfile && (
          <>
            <div className="bg-white rounded-xl shadow-md p-6 mb-6 border border-gray-100">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: "#6953a3" }}>
                  <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                </div>
                <div>
                  <h2 className="text-xl font-semibold" style={{ color: "#6953a3" }}>
                    Upload Resume
                  </h2>
                  <p className="text-sm text-gray-500">PDF, DOC, or Image format (OCR supported)</p>
                </div>
              </div>
              <p className="text-gray-600 mb-6 text-sm">
                Upload your resume and our AI will automatically extract your skills, experience, and other details to create your trainer profile.
              </p>

              {success && (
                <div className="mb-6 p-4 bg-green-50 border-l-4 border-green-500 text-green-800 rounded-r-lg shadow-sm">
                  <div className="flex items-start">
                    <svg className="w-5 h-5 mr-3 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                    </svg>
                    <div>
                      <p className="font-semibold mb-1">Success!</p>
                      <p className="text-sm">{success}</p>
                    </div>
                  </div>
                </div>
              )}

              {error && (
                <div className="mb-6 p-4 bg-red-50 border-l-4 border-red-500 text-red-800 rounded-r-lg shadow-sm">
                  <div className="flex items-start">
                    <svg className="w-5 h-5 mr-3 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                    </svg>
                    <div>
                      <p className="font-semibold mb-1">Error</p>
                      <p className="text-sm">{error}</p>
                    </div>
                  </div>
                </div>
              )}

              <form onSubmit={handleUpload} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold mb-2 text-gray-700">Name</label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:border-transparent transition"
                      style={{ focusRingColor: "#6953a3" }}
                      disabled={uploading}
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold mb-2 text-gray-700">Email</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your email address"
                      className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:border-transparent transition"
                      style={{ focusRingColor: "#6953a3" }}
                      disabled={uploading}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-2 text-gray-700">Resume File</label>
                  <div className="relative">
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                      onChange={(e) => setFile(e.target.files[0])}
                      className="w-full p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:border-transparent transition file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-gray-50 file:text-gray-700 hover:file:bg-gray-100"
                      style={{ focusRingColor: "#6953a3" }}
                      disabled={uploading}
                      required
                    />
                  </div>
                  <p className="text-xs text-gray-500 mt-1">Accepted formats: PDF, DOC, DOCX, JPG, PNG, JPEG (images use OCR)</p>
                </div>

                <button
                  type="submit"
                  disabled={uploading || !file || !name.trim() || !email.trim()}
                  className="w-full px-6 py-3 rounded-lg text-white font-semibold transition hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed shadow-md"
                  style={{ backgroundColor: "#6953a3" }}
                >
                  {uploading ? (
                    <span className="flex items-center justify-center gap-2">
                      <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      Uploading and Processing...
                    </span>
                  ) : (
                    "Upload Resume"
                  )}
                </button>
              </form>
            </div>

            {}
            {success && !loading && profile && (
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border-l-4 rounded-r-lg p-6 mb-6 shadow-sm" style={{ borderLeftColor: "#6953a3" }}>
                <div className="flex items-start">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 mr-4" style={{ backgroundColor: "#6953a3" }}>
                    <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="font-semibold mb-1" style={{ color: "#6953a3" }}>What's Next?</h3>
                    <p className="text-gray-700 text-sm">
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
    </div>
  );
}

