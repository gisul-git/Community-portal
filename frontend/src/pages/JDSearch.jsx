import React, { useState } from "react";
import { searchByJD, uploadJD } from "../api";

export default function JDSearch({ token }) {
  const [results, setResults] = useState([]);
  const [parsedJD, setParsedJD] = useState(null);
  const [showResults, setShowResults] = useState(false);
  const [selectedTrainers, setSelectedTrainers] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const [topK, setTopK] = useState(10);
  const [jdForm, setJdForm] = useState({
    domain: "",
    experienceYears: "",
    skills: "",
  });
  const [uploadedFileText, setUploadedFileText] = useState("");
  const [uploading, setUploading] = useState(false);

  async function handleFileUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    
    setUploading(true);
    try {
      const res = await uploadJD(token, file);
      setUploadedFileText(res.jd_text);
      setParsedJD(res.parsed);
      setShowResults(false);
      setSelectedTrainers(new Set());
      setUploading(false);
    } catch (err) {
      alert("Error uploading file: " + (err.message || "Unknown error"));
      setUploading(false);
    }
  }

  const handleFormChange = (field, value) => {
    setJdForm((prev) => ({ ...prev, [field]: value }));
    setUploadedFileText("");
    setShowResults(false);
    setSelectedTrainers(new Set());
  };

  const buildJDTextFromForm = () => {
    const { domain, experienceYears, skills } = jdForm;
    let text = "";
    if (domain) text += `Domain/Industry: ${domain}\n`;
    if (experienceYears) text += `Experience Required: ${experienceYears} years\n`;
    if (skills) text += `Skills Required: ${skills}\n`;
    return text.trim();
  };

  async function handleSearch() {
    const jdTextToUse = uploadedFileText || buildJDTextFromForm();
    
    if (!jdTextToUse.trim()) {
      alert("Please upload a JD file or fill in the JD form (Domain and Skills are required)");
      return;
    }
    
    if (!uploadedFileText) {
      if (!jdForm.domain.trim()) {
        alert("Domain/Industry is required");
        return;
      }
      if (!jdForm.skills.trim()) {
        alert("Skills Required is required");
        return;
      }
    }
    
    setLoading(true);
    try {
      const res = await searchByJD(token, jdTextToUse, topK);
      setResults(res.matches || []);
      setParsedJD(res.parsed_jd || null);
      setShowResults(true);
      setSelectedTrainers(new Set());
    } catch (err) {
      alert("Search failed: " + (err.message || "Unknown error"));
    } finally {
      setLoading(false);
    }
  }

  function toggleTrainerSelection(email) {
    const newSelected = new Set(selectedTrainers);
    if (newSelected.has(email)) {
      newSelected.delete(email);
    } else {
      newSelected.add(email);
    }
    setSelectedTrainers(newSelected);
  }

  return (
    <div className="bg-white p-6 rounded-lg shadow-md max-w-6xl mx-auto">
      <h2 className="text-2xl font-semibold mb-4" style={{ color: "#6953a3" }}>
        Search for Trainers
      </h2>

      {}
      <div className="mb-6 p-4 border rounded-md bg-gray-50">
        <label className="block text-sm font-semibold mb-2">Upload JD File (PDF/DOC)</label>
        <input
          type="file"
          accept=".pdf,.doc,.docx"
          onChange={handleFileUpload}
          disabled={uploading}
          className="mb-2"
        />
        {uploading && <p className="text-sm text-gray-600">Processing file...</p>}
      </div>

      {}
      <div className="mb-6 p-4 border rounded-md bg-gray-50">
        <label className="block text-sm font-semibold mb-3">Fill in Job Description Form</label>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {}
          <div>
            <label className="block text-xs font-medium mb-1 text-gray-700">
              Domain/Industry <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={jdForm.domain}
              onChange={(e) => handleFormChange("domain", e.target.value)}
              placeholder="e.g., Software Development, Data Science"
              className="w-full p-2 border rounded-md focus:outline-none focus:ring-2 text-sm"
              style={{ focusRingColor: "#6953a3" }}
              required
            />
          </div>

          {}
          <div>
            <label className="block text-xs font-medium mb-1 text-gray-700">Experience Required (Years)</label>
            <input
              type="number"
              value={jdForm.experienceYears}
              onChange={(e) => handleFormChange("experienceYears", e.target.value)}
              placeholder="e.g., 3"
              min="0"
              className="w-full p-2 border rounded-md focus:outline-none focus:ring-2 text-sm"
              style={{ focusRingColor: "#6953a3" }}
            />
          </div>

          {}
          <div className="md:col-span-2">
            <label className="block text-xs font-medium mb-1 text-gray-700">
              Skills Required (comma-separated) <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={jdForm.skills}
              onChange={(e) => handleFormChange("skills", e.target.value)}
              placeholder="e.g., Python, Docker, Kubernetes, AWS"
              className="w-full p-2 border rounded-md focus:outline-none focus:ring-2 text-sm"
              style={{ focusRingColor: "#6953a3" }}
              required
            />
          </div>
        </div>
      </div>

      {}
      <div className="mb-4">
        <label className="block text-sm font-semibold mb-2">Number of Trainers to Return</label>
        <input
          type="number"
          min="1"
          max="50"
          value={topK}
          onChange={(e) => setTopK(Math.max(1, Math.min(50, parseInt(e.target.value) || 10)))}
          className="w-32 p-2 border rounded-md focus:outline-none focus:ring-2"
          style={{ focusRingColor: "#6953a3" }}
        />
        <span className="ml-2 text-sm text-gray-600">(e.g., top 5 or 10)</span>
      </div>

      {}
      {parsedJD && (
        <div className="mb-4 p-4 border rounded-md bg-blue-50">
          <h3 className="font-semibold mb-2" style={{ color: "#6953a3" }}>Parsed JD Information:</h3>
          {parsedJD.skills && parsedJD.skills.length > 0 && (
            <p className="text-sm mb-1"><strong>Skills:</strong> {parsedJD.skills.join(", ")}</p>
          )}
          {parsedJD.experience_years && (
            <p className="text-sm mb-1"><strong>Experience Required:</strong> {parsedJD.experience_years} years</p>
          )}
          {parsedJD.domain && (
            <p className="text-sm mb-1"><strong>Domain:</strong> {parsedJD.domain}</p>
          )}
        </div>
      )}

      <button
        onClick={handleSearch}
        disabled={loading}
        className="text-white px-6 py-2 rounded-md font-semibold transition hover:opacity-90 disabled:opacity-50 mb-4"
        style={{ backgroundColor: "#6953a3" }}
      >
        {loading ? "Searching..." : "Search"}
      </button>

      {}
      {selectedTrainers.size > 0 && (
        <div className="mb-4 p-3 rounded-md" style={{ backgroundColor: "#f4e403" }}>
          <span className="font-semibold text-black">
            {selectedTrainers.size} trainer(s) selected
          </span>
        </div>
      )}

      {}
      <div className="mt-6 space-y-3">
        {showResults && results.length === 0 && (
          <p className="text-gray-500 text-center py-4">No matches found</p>
        )}
        {results.map((r, i) => (
          <div
            key={i}
            className={`p-4 border rounded-md transition ${
              selectedTrainers.has(r.email)
                ? "bg-yellow-100 border-yellow-400"
                : "bg-gray-50 hover:bg-gray-100"
            }`}
          >
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  <input
                    type="checkbox"
                    checked={selectedTrainers.has(r.email)}
                    onChange={() => toggleTrainerSelection(r.email)}
                    className="w-5 h-5"
                  />
                  <div className="font-semibold text-lg" style={{ color: "#6953a3" }}>
                    {r.name || "Unknown Trainer"}
                  </div>
                </div>
                <div className="text-sm text-gray-600 mb-2">{r.email}</div>
                <div className="flex flex-wrap gap-3 mt-2">
                  <div className="text-sm text-gray-700">
                    <span className="font-semibold">Phone:</span> {r.phone && r.phone.trim() ? r.phone : "N/A"}
                  </div>
                  <div className="text-sm text-gray-700">
                    <span className="font-semibold">Location:</span> {r.location && r.location.trim() ? r.location : "N/A"}
                  </div>
                </div>
                <div className="text-sm mt-2">
                  <span className="font-semibold">Skills: </span>
                  <span className="text-gray-700">
                    {r.skills && r.skills.length > 0 ? r.skills.join(", ") : "N/A"}
                  </span>
                </div>
                <div className="text-sm mt-1">
                  <span className="font-semibold">Experience: </span>
                  <span className="text-gray-700">
                    {r.experience_years ? `${r.experience_years} years` : "N/A"}
                  </span>
                </div>
                {r.education && (
                  <div className="text-sm mt-1">
                    <span className="font-semibold">Education: </span>
                    <span className="text-gray-700">
                      {typeof r.education === 'string' ? (
                        r.education
                      ) : Array.isArray(r.education) ? (
                        r.education.map((edu, idx) => 
                          typeof edu === 'string' ? edu : 
                          `${edu.degree || ''}${edu.institution ? ` from ${edu.institution}` : ''}${edu.year ? ` (${edu.year})` : ''}`
                        ).filter(Boolean).join(', ')
                      ) : typeof r.education === 'object' ? (
                        <>
                          {r.education.degree && <span className="font-medium">{r.education.degree}</span>}
                          {r.education.institution && <span className="ml-2">from {r.education.institution}</span>}
                          {(r.education.year || r.education.duration) && <span className="ml-2 text-gray-600">({r.education.year || r.education.duration})</span>}
                          {r.education.CGPA && <span className="ml-2 text-gray-600">- CGPA: {r.education.CGPA}</span>}
                        </>
                      ) : (
                        String(r.education)
                      )}
                    </span>
                  </div>
                )}
                {r.certifications && r.certifications.length > 0 && (
                  <div className="text-sm mt-1">
                    <span className="font-semibold">Certifications: </span>
                    <span className="text-gray-700">{r.certifications.join(", ")}</span>
                  </div>
                )}
                
                <div className="text-sm mt-1">
                  <span className="font-semibold">Current Company: </span>
                  <span className="text-gray-700">{r.current_company || "N/A"}</span>
                </div>
                
                <div className="text-sm mt-1">
                  <span className="font-semibold">Companies Worked: </span>
                  <span className="text-gray-700">
                    {r.companies && r.companies.length > 0 ? r.companies.join(", ") : "N/A"}
                  </span>
                </div>
                
                {r.clients && r.clients.length > 0 && (
                  <div className="text-sm mt-1">
                    <span className="font-semibold">Clients: </span>
                    <span className="text-gray-700">{r.clients.join(", ")}</span>
                  </div>
                )}
              </div>
              <div className="ml-4">
                <div
                  className="px-3 py-1 rounded-full text-sm font-semibold"
                  style={{ backgroundColor: "#f4e403", color: "#000" }}
                  title={`Cosine similarity score: ${(r.score || r.match_score || 0).toFixed(3)}`}
                >
                  {Math.round((r.score || r.match_score || 0) * 100)}% Match
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
