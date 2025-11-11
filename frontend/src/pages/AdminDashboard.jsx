import React, { useState, useEffect } from "react";
import BulkUpload from "./BulkUpload.jsx";
import JDSearch from "./JDSearch.jsx";
import { searchByText, getAllTrainers, deleteTrainerByAdmin } from "../api";
import gisulLogo from "../assets/gisul final logo yellow-01 2.png";

const API_BASE = "http://localhost:8000";

export default function AdminDashboard({ token, onLogout }) {
  const [tab, setTab] = useState("upload");

  return (
    <div className="min-h-screen" style={{ backgroundColor: "#f9f9f9" }}>
      <header
        className="text-white px-6 py-3 flex items-center shadow-lg relative"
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
          <h1 className="text-2xl font-semibold">Admin Dashboard</h1>
        </div>
        <div className="flex items-center gap-4 ml-auto">
          <nav className="flex items-center gap-2">
            <button
              onClick={() => setTab("upload")}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all duration-200 ${
                tab === "upload" 
                  ? "bg-white/20 font-semibold shadow-md" 
                  : "hover:bg-white/10 hover:scale-105"
              }`}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              <span>Bulk Upload</span>
            </button>
            <button
              onClick={() => setTab("jd")}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all duration-200 ${
                tab === "jd" 
                  ? "bg-white/20 font-semibold shadow-md" 
                  : "hover:bg-white/10 hover:scale-105"
              }`}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <span>JD Search</span>
            </button>
            <button
              onClick={() => setTab("search")}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all duration-200 ${
                tab === "search" 
                  ? "bg-white/20 font-semibold shadow-md" 
                  : "hover:bg-white/10 hover:scale-105"
              }`}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
              <span>Trainer Search</span>
            </button>
            <button
              onClick={() => setTab("list")}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all duration-200 ${
                tab === "list" 
                  ? "bg-white/20 font-semibold shadow-md" 
                  : "hover:bg-white/10 hover:scale-105"
              }`}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
              <span>Trainers List</span>
            </button>
          </nav>
          <button
            onClick={onLogout}
            className="px-4 py-2 rounded-md font-semibold transition hover:opacity-90 shadow-sm"
            style={{ backgroundColor: "#f4e403", color: "#000" }}
          >
            Logout
          </button>
        </div>
      </header>

      <main className="p-6">
        {tab === "upload" && <BulkUpload token={token} />}
        {tab === "jd" && <JDSearch token={token} />}
        {tab === "search" && <TrainerSearch token={token} />}
        {tab === "list" && <TrainersList token={token} />}
      </main>
    </div>
  );
}

function TrainerSearch({ token }) {
  const [searchQuery, setSearchQuery] = useState(() => {
    const saved = localStorage.getItem("trainerSearchDraft_query");
    return saved || "";
  });
  const [locationQuery, setLocationQuery] = useState(() => {
    const saved = localStorage.getItem("trainerSearchDraft_location");
    return saved || "";
  });
  const [results, setResults] = useState(() => {
    const saved = localStorage.getItem("trainerSearchDraft_results");
    return saved ? JSON.parse(saved) : [];
  });
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(() => {
    const saved = localStorage.getItem("trainerSearchDraft_hasSearched");
    return saved === "true";
  });
  const [expandedSkills, setExpandedSkills] = useState({});
  const [selectedTrainers, setSelectedTrainers] = useState(new Set());

  const truncateText = (text, limit = 120) => {
    if (!text) return "";
    return text.length > limit ? text.slice(0, limit) + "..." : text;
  };

  const toggleSkills = (index) => {
    setExpandedSkills((prev) => ({
      ...prev,
      [index]: !prev[index],
    }));
  };

  useEffect(() => {
    localStorage.setItem("trainerSearchDraft_query", searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    localStorage.setItem("trainerSearchDraft_location", locationQuery);
  }, [locationQuery]);

  useEffect(() => {
    localStorage.setItem("trainerSearchDraft_results", JSON.stringify(results));
  }, [results]);

  useEffect(() => {
    localStorage.setItem("trainerSearchDraft_hasSearched", String(hasSearched));
  }, [hasSearched]);

  const handleClear = () => {
    setSearchQuery("");
    setLocationQuery("");
    setResults([]);
    setHasSearched(false);
    setExpandedSkills({});
    setSelectedTrainers(new Set());
    localStorage.removeItem("trainerSearchDraft_query");
    localStorage.removeItem("trainerSearchDraft_location");
    localStorage.removeItem("trainerSearchDraft_results");
    localStorage.removeItem("trainerSearchDraft_hasSearched");
  };

  const handleDownloadPDF = async (email, name) => {
    try {
      const response = await fetch(`${API_BASE}/admin/trainer/${encodeURIComponent(email)}/download_pdf`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      
      if (!response.ok) {
        throw new Error("Failed to download PDF");
      }
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${name.replace(/\s+/g, "_")}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      alert("Error downloading PDF: " + (err.message || "Unknown error"));
    }
  };

  const handleExportToExcel = async () => {
    if (selectedTrainers.size === 0) {
      alert("Please select at least one trainer");
      return;
    }
    
    try {
      const response = await fetch(`${API_BASE}/admin/export_trainers_to_excel`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          trainer_emails: Array.from(selectedTrainers),
        }),
      });
      
      if (!response.ok) {
        throw new Error("Failed to export to Excel");
      }
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "trainers_export.xlsx";
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      alert("Error exporting to Excel: " + (err.message || "Unknown error"));
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) {
      alert("Please enter a search query");
      return;
    }
    
    setLoading(true);
    try {
      const data = await searchByText(token, searchQuery, locationQuery);
      console.log("Search response:", data);
      const matches = data.matches || [];
      console.log("Matches found:", matches.length);
      if (matches.length > 0) {
        console.log("First match data:", matches[0]);
        console.log("First match phone:", matches[0].phone);
        console.log("First match location:", matches[0].location);
        console.log("First match skills:", matches[0].skills);
      }
      setResults(matches);
      setHasSearched(true);
    } catch (err) {
      console.error("Search error:", err);
      alert("Search failed: " + (err.message || "Unknown error"));
      setResults([]);
      setHasSearched(true);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === "Enter") {
      handleSearch();
    }
  };

  return (
    <div className="bg-white p-6 rounded-lg shadow-md max-w-6xl mx-auto">
      <h2 className="text-2xl font-semibold mb-4 text-gray-800" style={{ color: "#6953a3" }}>
        Trainer Search Engine
      </h2>

      <div className="mb-6">
        <div className="flex items-center space-x-2 mb-3">
          <input
            type="text"
            placeholder="Search trainers (e.g., Azure DevOps, Data Engineer, Tableau)"
            className="border border-gray-300 rounded-xl p-3 flex-1 focus:outline-none focus:ring-2 focus:ring-blue-500"
            style={{ focusRingColor: "#6953a3" }}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyPress={handleKeyPress}
          />
          <button
            onClick={handleSearch}
            disabled={loading}
            className="bg-blue-600 text-white px-6 py-3 rounded-xl hover:bg-blue-700 transition disabled:opacity-50 font-semibold"
            style={{ backgroundColor: "#6953a3" }}
          >
            {loading ? "Searching..." : "Search"}
          </button>
          {(searchQuery || results.length > 0 || hasSearched) && (
            <button
              onClick={handleClear}
              disabled={loading}
              className="bg-gray-500 text-white px-6 py-3 rounded-xl hover:bg-gray-600 transition disabled:opacity-50 font-semibold"
            >
              Clear
            </button>
          )}
        </div>
        <div className="flex items-center space-x-2">
          <input
            type="text"
            placeholder="Filter by location (e.g., Mangalore, Bangalore, Mumbai)"
            className="border border-gray-300 rounded-xl p-2 flex-1 focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
            value={locationQuery}
            onChange={(e) => setLocationQuery(e.target.value)}
            onKeyPress={handleKeyPress}
          />
        </div>
      </div>

      {loading && (
        <div className="text-center py-8">
          <p className="text-gray-500">Searching...</p>
        </div>
      )}

      {!loading && hasSearched && results.length === 0 && (
        <div className="text-center py-8">
          <p className="text-gray-500">No matching trainers found. Try a different search query.</p>
        </div>
      )}

      {!loading && results.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm text-gray-600">
              Found {results.length} matching trainer(s)
            </p>
            {selectedTrainers.size > 0 && (
              <button
                onClick={handleExportToExcel}
                className="px-4 py-2 rounded-lg text-white font-semibold transition hover:opacity-90"
                style={{ backgroundColor: "#6953a3" }}
              >
                Export {selectedTrainers.size} Selected to Excel
              </button>
            )}
          </div>
          {results.map((r, i) => (
            <div
              key={i}
              className={`border p-4 rounded-xl shadow-sm bg-white hover:shadow-md transition ${
                selectedTrainers.has(r.email) ? "border-purple-500 border-2" : ""
              }`}
            >
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-start gap-3 flex-1">
                  <input
                    type="checkbox"
                    checked={selectedTrainers.has(r.email)}
                    onChange={(e) => {
                      const newSelected = new Set(selectedTrainers);
                      if (e.target.checked) {
                        newSelected.add(r.email);
                      } else {
                        newSelected.delete(r.email);
                      }
                      setSelectedTrainers(newSelected);
                    }}
                    className="mt-1 w-5 h-5"
                  />
                  <div className="flex-1">
                    <h3 className="text-lg font-semibold" style={{ color: "#6953a3" }}>
                      {r.name || "Unknown Trainer"}
                    </h3>
                    <p className="text-sm text-gray-600 mb-1">{r.email}</p>
                    <div className="flex flex-wrap gap-3 mt-2">
                      <p className="text-sm text-gray-700">
                        <span className="font-semibold">Phone:</span> {r.phone && r.phone.trim() ? r.phone : "N/A"}
                      </p>
                      <p className="text-sm text-gray-700">
                        <span className="font-semibold">Location:</span> {r.location && r.location.trim() ? r.location : "N/A"}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleDownloadPDF(r.email, r.name)}
                    className="px-3 py-1 rounded-lg text-white text-xs font-semibold transition hover:opacity-90"
                    style={{ backgroundColor: "#e11d48" }}
                    title="Download PDF"
                  >
                    Download PDF
                  </button>
                  <div
                    className="px-3 py-1 rounded-full text-sm font-semibold"
                    style={{ backgroundColor: "#f4e403", color: "#000" }}
                  >
                    {r.match_percentage !== undefined ? r.match_percentage : Math.round((r.score || 0) * 100)}% Match
                  </div>
                </div>
              </div>
              
              {(() => {
                if (r.skills && r.skills.length > 0) {
                  const skillsText = r.skills.join(", ");
                  const isExpanded = expandedSkills[i];
                  const shouldTruncate = skillsText.length > 120;
                  return (
                    <div className="text-sm text-gray-700 mt-3 pt-2 border-t border-gray-200">
                      <span className="font-semibold">Skills: </span>
                      <span>
                        {isExpanded || !shouldTruncate ? skillsText : truncateText(skillsText, 120)}
                      </span>
                      {shouldTruncate && (
                        <button
                          onClick={() => toggleSkills(i)}
                          className="text-indigo-600 text-sm ml-2 hover:underline font-medium"
                          style={{ color: "#6953a3" }}
                        >
                          {isExpanded ? "View Less" : "View More"}
                        </button>
                      )}
                    </div>
                  );
                } else {
                  return (
                    <div className="text-sm text-gray-700 mt-3 pt-2 border-t border-gray-200">
                      <span className="font-semibold">Skills: </span>
                      <span>N/A</span>
                    </div>
                  );
                }
              })()}
              
              <p className="text-sm text-gray-700 mt-1">
                <span className="font-semibold">Experience: </span>
                {r.experience_years ? `${r.experience_years} years` : "N/A"}
              </p>
              
              {r.certifications && r.certifications.length > 0 && (
                <p className="text-sm text-gray-700 mt-1">
                  <span className="font-semibold">Certifications: </span>
                  {r.certifications.join(", ")}
                </p>
              )}
              
              <p className="text-sm text-gray-700 mt-1">
                <span className="font-semibold">Current Company: </span>
                <span className="text-gray-700">{r.current_company || "N/A"}</span>
              </p>
              
              <p className="text-sm text-gray-700 mt-1">
                <span className="font-semibold">Companies Worked: </span>
                <span className="text-gray-700">
                  {r.companies && r.companies.length > 0 ? r.companies.join(", ") : "N/A"}
                </span>
              </p>
              
              {r.clients && r.clients.length > 0 && (
                <p className="text-sm text-gray-700 mt-1">
                  <span className="font-semibold">Clients: </span>
                  <span className="text-gray-700">{r.clients.join(", ")}</span>
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {hasSearched && !loading && results.length === 0 && (
        <p className="text-gray-500 text-center py-8">
          No matches found. Try a different search query.
        </p>
      )}
    </div>
  );
}

function TrainersList({ token }) {
  const [trainers, setTrainers] = useState([]);
  const [filteredTrainers, setFilteredTrainers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [experienceFilter, setExperienceFilter] = useState("all");
  const [skillDomainFilter, setSkillDomainFilter] = useState("all");
  const [deleting, setDeleting] = useState(null);

  const skillDomainOptions = React.useMemo(() => {
    const domains = new Set();
    trainers.forEach((trainer) => {
      if (!trainer) return;
      const value = trainer.skill_domains;
      if (Array.isArray(value)) {
        value.forEach((domain) => {
          if (typeof domain === "string" && domain.trim()) {
            domains.add(domain.trim());
          }
        });
      } else if (typeof value === "string" && value.trim()) {
        domains.add(value.trim());
      }
    });
    return Array.from(domains).sort((a, b) => a.localeCompare(b));
  }, [trainers]);

  useEffect(() => {
    loadTrainers();
  }, []);

  useEffect(() => {
    applyFilters();
  }, [trainers, searchQuery, experienceFilter, skillDomainFilter]);

  async function loadTrainers() {
    try {
      setLoading(true);
      const data = await getAllTrainers(token);
      console.log("Trainers list response:", data);
      
      if (data.status === "success" && Array.isArray(data.trainers)) {
        const trainersList = data.trainers || [];
        console.log("Loaded trainers:", trainersList.length);
        setTrainers(trainersList);
        setFilteredTrainers(trainersList);
      } else if (Array.isArray(data)) {
        console.log("Response is array, loaded trainers:", data.length);
        setTrainers(data);
        setFilteredTrainers(data);
      } else {
        console.error("Unexpected response format:", data);
        alert("Failed to load trainers: Unexpected response format. Check console for details.");
        setTrainers([]);
        setFilteredTrainers([]);
      }
    } catch (err) {
      console.error("Failed to load trainers", err);
      const errorMsg = err.message || err.detail || "Unknown error";
      alert("Error loading trainers: " + errorMsg);
      setTrainers([]);
      setFilteredTrainers([]);
    } finally {
      setLoading(false);
    }
  }

  function applyFilters() {
    let filtered = [...trainers];

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (trainer) =>
          (trainer.name && trainer.name.toLowerCase().includes(query)) ||
          (trainer.email && trainer.email.toLowerCase().includes(query))
      );
    }

    if (experienceFilter !== "all") {
      if (experienceFilter === "none") {
        filtered = filtered.filter(
          (trainer) =>
            trainer.experience_years === null ||
            trainer.experience_years === undefined ||
            trainer.experience_years === ""
        );
      } else {
        const [min, max] = experienceFilter.split("-").map(Number);
        if (max === undefined) {
          filtered = filtered.filter(
            (trainer) =>
              trainer.experience_years !== null &&
              trainer.experience_years !== undefined &&
              trainer.experience_years !== "" &&
              Number(trainer.experience_years) >= min
          );
        } else {
          filtered = filtered.filter(
            (trainer) =>
              trainer.experience_years !== null &&
              trainer.experience_years !== undefined &&
              trainer.experience_years !== "" &&
              Number(trainer.experience_years) >= min &&
              Number(trainer.experience_years) <= max
          );
        }
      }
    }

    if (skillDomainFilter !== "all") {
      const filterValue = skillDomainFilter.toLowerCase();
      filtered = filtered.filter((trainer) => {
        const value = trainer.skill_domains;
        const domains = Array.isArray(value)
          ? value
          : typeof value === "string" && value.trim()
          ? [value]
          : [];
        return domains.some(
          (domain) => typeof domain === "string" && domain.trim().toLowerCase() === filterValue
        );
      });
    }

    setFilteredTrainers(filtered);
  }

  function handleSearch() {
    applyFilters();
  }

  function handleKeyPress(e) {
    if (e.key === "Enter") {
      handleSearch();
    }
  }

  async function handleDeleteTrainer(email, name) {
    const confirmed = window.confirm(
      `Are you sure you want to delete trainer "${name || email}"? This action cannot be undone and will remove them from the database and search index.`
    );
    if (!confirmed) return;

    try {
      setDeleting(email);
      const res = await deleteTrainerByAdmin(token, email);
      if (res.status === "success") {
        setTrainers((prev) => prev.filter((t) => t.email !== email));
        await loadTrainers();
      } else {
        alert(res.detail || res.message || "Failed to delete trainer");
      }
    } catch (err) {
      alert("Error deleting trainer: " + (err.message || "Unknown error"));
    } finally {
      setDeleting(null);
    }
  }

  const experienceYears = [...new Set(trainers.map((t) => t.experience_years).filter((y) => y !== null && y !== undefined))].sort((a, b) => a - b);

  return (
    <div className="bg-white p-6 rounded-lg shadow-md max-w-7xl mx-auto">
      <h2 className="text-2xl font-semibold mb-6 text-gray-800" style={{ color: "#6953a3" }}>
        Trainers List
      </h2>

      {}
      <div className="flex items-center gap-3 mb-6">
        <input
          type="text"
          placeholder="Search by name or email..."
          className="flex-1 border border-gray-300 rounded-lg p-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
          style={{ focusRingColor: "#6953a3" }}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyPress={handleKeyPress}
        />
        <button
          onClick={handleSearch}
          className="px-6 py-3 rounded-lg text-white font-semibold transition hover:opacity-90"
          style={{ backgroundColor: "#6953a3" }}
        >
          Search
        </button>
      </div>

      {loading ? (
        <div className="text-center py-8">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading trainers...</p>
        </div>
      ) : (
        <>
          <div className="mb-4 text-sm text-gray-600">
            Showing {filteredTrainers.length} of {trainers.length} trainer(s)
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b-2 border-gray-200">
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">Name</th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">Email</th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">
                    <div className="flex items-center gap-2">
                      <span>Skill Domain</span>
                      <select
                        value={skillDomainFilter}
                        onChange={(e) => setSkillDomainFilter(e.target.value)}
                        className="ml-2 px-2 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                        style={{ focusRingColor: "#6953a3" }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <option value="all">All</option>
                        {skillDomainOptions.map((domain) => (
                          <option key={domain} value={domain}>
                            {domain}
                          </option>
                        ))}
                      </select>
                    </div>
                  </th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">
                    <div className="flex items-center gap-2">
                      <span>Experience (Years)</span>
                      <select
                        value={experienceFilter}
                        onChange={(e) => setExperienceFilter(e.target.value)}
                        className="ml-2 px-2 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                        style={{ focusRingColor: "#6953a3" }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <option value="all">All</option>
                        <option value="none">No Experience</option>
                        <option value="0-2">0-2 years</option>
                        <option value="3-5">3-5 years</option>
                        <option value="6-10">6-10 years</option>
                        <option value="10+">10+ years</option>
                      </select>
                    </div>
                  </th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTrainers.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="px-4 py-8 text-center text-gray-500">
                      No trainers found matching your criteria.
                    </td>
                  </tr>
                ) : (
                  filteredTrainers.map((trainer, index) => {
                    if (!trainer || typeof trainer !== 'object') {
                      console.warn("Invalid trainer data at index", index, trainer);
                      return null;
                    }
                    const trainerName = String(trainer.name || "N/A");
                    const trainerEmail = String(trainer.email || "N/A");
                    const experienceYears =
                      trainer.experience_years !== null &&
                      trainer.experience_years !== undefined &&
                      trainer.experience_years !== ""
                        ? Number(trainer.experience_years)
                        : null;
                    const skillDomains = Array.isArray(trainer.skill_domains)
                      ? trainer.skill_domains
                      : typeof trainer.skill_domains === "string" && trainer.skill_domains
                      ? [trainer.skill_domains]
                      : [];
                    
                    return (
                      <tr
                        key={trainerEmail || index}
                        className="border-b border-gray-100 hover:bg-gray-50 transition"
                      >
                        <td className="px-4 py-3 text-sm text-gray-800">
                          {trainerName}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {trainerEmail}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700">
                          {skillDomains.length > 0 ? skillDomains.join(", ") : "N/A"}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700">
                          {experienceYears !== null && !Number.isNaN(experienceYears)
                            ? `${experienceYears} ${experienceYears === 1 ? "year" : "years"}`
                            : "N/A"}
                        </td>
                        <td className="px-4 py-3 text-sm">
                          <button
                            onClick={() => handleDeleteTrainer(trainerEmail, trainerName)}
                            disabled={deleting === trainerEmail || !trainerEmail || trainerEmail === "N/A"}
                            className="px-3 py-1.5 rounded-lg text-white text-xs font-semibold transition hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                            style={{ backgroundColor: "#e11d48" }}
                            title="Delete trainer"
                          >
                            {deleting === trainerEmail ? (
                              <span className="flex items-center gap-1">
                                <svg className="animate-spin h-3 w-3" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                Deleting...
                              </span>
                            ) : (
                              "Delete"
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  }).filter(Boolean)
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
