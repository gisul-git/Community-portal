const API_BASE = " "

export async function adminLogin(email, password) {
  const res = await fetch(`${API_BASE}/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, role: "admin" }),
  });
  return res.json();
}

export async function trainerSignup(name, email, password) {
  const res = await fetch(`${API_BASE}/trainer/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, email, password }),
  });
  return res.json();
}

export async function trainerLogin(email, password) {
  const res = await fetch(`${API_BASE}/trainer/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, role: "trainer" }),
  });
  return res.json();
}

export async function startBulkUpload(token, files) {
  const fd = new FormData();
  for (const f of files) fd.append("files", f);
  const res = await fetch(`${API_BASE}/admin/bulk_upload_start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: fd,
  });
  return res.json();
}

export async function getTaskStatus(id) {
  const res = await fetch(`${API_BASE}/tasks/${id}`);
  return res.json();
}

export async function uploadJD(token, file) {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${API_BASE}/admin/upload_jd`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: fd,
  });
  return res.json();
}

export async function searchByJD(token, jdText, topK = 10) {
  const res = await fetch(`${API_BASE}/admin/search_by_jd`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ jd_text: jdText, top_k: topK }),
  });
  return res.json();
}

export async function searchByText(token, query, location = "") {
  const res = await fetch(`${API_BASE}/admin/search_by_text`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, location }),
  });
  return res.json();
}

export async function getAllTrainers(token) {
  const res = await fetch(`${API_BASE}/admin/trainers_list`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({ detail: res.statusText }));
    const error = new Error(errorData.detail || errorData.message || "Failed to fetch trainers");
    error.response = { json: () => Promise.resolve(errorData), status: res.status, statusText: res.statusText };
    throw error;
  }
  return res.json();
}

export async function deleteTrainerByAdmin(token, trainerEmail) {
  const res = await fetch(`${API_BASE}/admin/trainers/${encodeURIComponent(trainerEmail)}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return res.json();
}

export async function uploadResume(token, file, name, email) {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("name", name);
  fd.append("email", email);
  const res = await fetch(`${API_BASE}/trainer/upload_resume`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: fd,
  });
  
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({ detail: res.statusText }));
    const error = new Error(errorData.detail || errorData.message || "Upload failed");
    error.response = { json: () => Promise.resolve(errorData), status: res.status, statusText: res.statusText };
    throw error;
  }
  
  return res.json();
}

export async function getTrainerProfile(token) {
  const res = await fetch(`${API_BASE}/trainer/profile`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return res.json();
}

export async function deleteTrainerProfile(token) {
  const res = await fetch(`${API_BASE}/trainer/profile`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return res.json();
}
