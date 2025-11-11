import React, { useState, useEffect, useRef } from "react";
import { startBulkUpload, getTaskStatus } from "../api";

export default function BulkUpload({ token }) {
  const [files, setFiles] = useState([]);
  const [taskId, setTaskId] = useState(null);
  const [progress, setProgress] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  
  const pollingIntervalRef = useRef(null);

  useEffect(() => {
    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!taskId) {
      return;
    }

    if (taskId === "undefined" || taskId === null) {
      console.error("Invalid taskId, cannot start polling");
      return;
    }

    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }

    console.log(`Starting polling for task: ${taskId}`);

    pollingIntervalRef.current = setInterval(async () => {
      try {
        const status = await getTaskStatus(taskId);
        
        setProgress(status);

        if (status.state === "SUCCESS" || status.state === "FAILURE" || status.state === "ERROR") {
          console.log(`Task ${taskId} completed with state: ${status.state}`);
          
          if (pollingIntervalRef.current) {
            clearInterval(pollingIntervalRef.current);
            pollingIntervalRef.current = null;
            console.log(`Stopped polling for task ${taskId}`);
          }

          setUploading(false);
          
          if (status.state === "SUCCESS") {
            const result = status.result || {};
            const imported = result.imported || 0;
            const total = result.total || 0;
            const failedFiles = result.failed_files || [];
            console.log(`Task SUCCESS: Imported ${imported}/${total} resumes`);
            
          } else if (status.state === "FAILURE" || status.state === "ERROR") {
            const errorMsg = status.info || "Unknown error";
            console.log(`Task FAILURE/ERROR: ${errorMsg}`);
          }
        }
      } catch (err) {
        console.error("Error polling task status:", err);
        setError(`Error checking status: ${err.message}`);
        
        if (pollingIntervalRef.current) {
          clearInterval(pollingIntervalRef.current);
          pollingIntervalRef.current = null;
        }
        setUploading(false);
      }
    }, 2500);

    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    };
  }, [taskId]);

  function handleClear() {
    setTaskId(null);
    setProgress(null);
    setFiles([]);
    setError(null);
    setUploading(false);
    const fileInput = document.getElementById('file-upload');
    if (fileInput) fileInput.value = '';
  }

  async function handleUpload() {
    if (uploading) {
      alert("Upload already in progress. Please wait for it to complete.");
      return;
    }

    if (!files || files.length === 0) {
      alert("Please select at least one file to upload");
      return;
    }

    setError(null);
    setProgress(null);
    setUploading(true);

    try {
      const res = await startBulkUpload(token, files);
      
      if (!res || !res.task_id) {
        throw new Error("Invalid response: task_id not found");
      }

      const receivedTaskId = res.task_id;
      
      if (!receivedTaskId || receivedTaskId === "undefined") {
        throw new Error("Invalid task_id received from server");
      }

      console.log(`Received task_id: ${receivedTaskId}`);
      
      setTaskId(receivedTaskId);
      
      setProgress({ state: "PENDING", info: "Upload started, waiting for processing..." });
      
    } catch (err) {
      console.error("Upload error:", err);
      setError(`Upload failed: ${err.message || "Unknown error"}`);
      setUploading(false);
      setTaskId(null);
    }
  }

  const getProgressPercentage = () => {
    if (!progress || !progress.info) return 0;
    if (progress.state === "PROGRESS" && progress.info) {
      const current = progress.info.current || 0;
      const total = progress.info.total || 1;
      return Math.round((current / total) * 100);
    }
    return 0;
  };

  return (
    <div className="bg-white p-6 rounded-xl shadow-md max-w-4xl mx-auto border border-gray-100">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-12 h-12 rounded-lg flex items-center justify-center" style={{ backgroundColor: "#6953a3" }}>
          <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
          </svg>
        </div>
        <div>
          <h2 className="text-2xl font-semibold" style={{ color: "#6953a3" }}>
            Bulk Upload Resumes
          </h2>
          <p className="text-sm text-gray-500">Upload multiple resume files at once</p>
        </div>
      </div>

      {}
      <div className="mb-6">
        <label className="block text-sm font-semibold mb-3 text-gray-700">Select Resume Files (PDF/DOC/Images)</label>
        <div className="relative">
          <div className="border-2 border-dashed rounded-xl p-8 text-center transition-colors hover:border-purple-400"
               style={{ borderColor: files.length > 0 ? "#6953a3" : "#d1d5db" }}>
            <input
              type="file"
              multiple
              accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
              onChange={(e) => setFiles(Array.from(e.target.files))}
              disabled={uploading}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              id="file-upload"
            />
            <div className="pointer-events-none">
              <svg className="w-12 h-12 mx-auto mb-3" style={{ color: "#6953a3" }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              <p className="text-gray-600 font-medium mb-1">
                {files.length > 0 ? `${files.length} file(s) selected` : "Click to select files or drag and drop"}
              </p>
              <p className="text-xs text-gray-500">PDF, DOC, DOCX, JPG, PNG, or JPEG files (images use OCR)</p>
            </div>
          </div>
        </div>

        {}
        {files.length > 0 && (
          <div className="mt-4 space-y-2">
            <p className="text-sm font-semibold text-gray-700">Selected Files:</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-48 overflow-y-auto">
              {files.map((file, index) => (
                <div
                  key={index}
                  className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200 hover:bg-gray-100 transition"
                >
                  <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: "#6953a3" }}>
                    <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 truncate">{file.name}</p>
                    <p className="text-xs text-gray-500">{(file.size / 1024).toFixed(1)} KB</p>
                  </div>
                  <button
                    onClick={() => {
                      const newFiles = files.filter((_, i) => i !== index);
                      setFiles(newFiles);
                      const fileInput = document.getElementById('file-upload');
                      if (fileInput) fileInput.value = '';
                    }}
                    className="p-1 rounded hover:bg-red-100 transition"
                    disabled={uploading}
                    title="Remove file"
                  >
                    <svg className="w-4 h-4 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex gap-3">
        <button
          onClick={handleUpload}
          disabled={uploading || files.length === 0}
          className="flex-1 px-6 py-3 rounded-lg text-white font-semibold transition hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed shadow-md flex items-center justify-center gap-2"
          style={{ backgroundColor: "#6953a3" }}
        >
          {uploading ? (
            <>
              <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Uploading...
            </>
          ) : (
            <>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              Start Upload ({files.length} {files.length === 1 ? 'file' : 'files'})
            </>
          )}
        </button>
        
        {(progress && (progress.state === "SUCCESS" || progress.state === "FAILURE" || progress.state === "ERROR")) && (
          <button
            onClick={handleClear}
            className="px-6 py-3 rounded-lg text-gray-700 font-semibold transition hover:bg-gray-100 border-2 border-gray-300 shadow-md flex items-center justify-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Start New Upload
          </button>
        )}
      </div>

      {error && (
        <div className="mt-4 p-4 bg-red-50 border-l-4 border-red-500 text-red-800 rounded-r-lg shadow-sm">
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

      {progress && (
        <div className="mt-6 p-5 border rounded-xl bg-gradient-to-br from-gray-50 to-white shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: "#6953a3" }}>
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold" style={{ color: "#6953a3" }}>
              Upload Progress
            </h3>
          </div>
          
          {progress.state === "PROGRESS" && progress.info && (
            <div className="mb-4">
              <div className="flex justify-between items-center text-sm mb-2">
                <span className="font-medium text-gray-700">{progress.info.status || "Processing files..."}</span>
                <span className="font-semibold" style={{ color: "#6953a3" }}>
                  {progress.info.current || 0} / {progress.info.total || 0}
                </span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-3 mb-2 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ 
                    backgroundColor: "#6953a3",
                    width: `${getProgressPercentage()}%` 
                  }}
                ></div>
              </div>
              <div className="flex justify-between items-center text-xs text-gray-600">
                <span>{getProgressPercentage()}% complete</span>
                {progress.info.step && (
                  <span className="px-2 py-1 bg-gray-200 rounded-full">{progress.info.step}</span>
                )}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-gray-700">Status:</span>
              <span className={`text-sm font-medium px-3 py-1 rounded-full ${
                progress.state === "SUCCESS" ? "bg-green-100 text-green-800" :
                progress.state === "FAILURE" || progress.state === "ERROR" ? "bg-red-100 text-red-800" :
                progress.state === "PROGRESS" ? "bg-blue-100 text-blue-800" :
                "bg-gray-100 text-gray-800"
              }`}>
                {progress.state}
              </span>
            </div>
            
            {progress.state === "SUCCESS" && progress.result && (
              <div className="p-4 bg-green-50 border-l-4 border-green-500 rounded-r-lg">
                <div className="flex items-start">
                  <svg className="w-5 h-5 mr-3 mt-0.5 text-green-600 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                  <div className="flex-1">
                    <p className="font-semibold text-green-800 mb-1">Upload Successful!</p>
                    <p className="text-sm text-green-700">
                      Successfully imported <strong>{progress.result.imported || 0}</strong> out of{" "}
                      <strong>{progress.result.total || 0}</strong> resumes
                    </p>
                    {progress.result.failed_files && progress.result.failed_files.length > 0 && (
                      <div className="mt-3 p-4 bg-red-50 border-2 border-red-300 rounded-lg">
                        <div className="flex items-start gap-2 mb-2">
                          <svg className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                          </svg>
                          <p className="text-sm font-bold text-red-800">
                            ⚠️ {progress.result.failed_files.length} file(s) could not be processed:
                          </p>
                        </div>
                        <ul className="list-disc list-inside text-sm text-red-700 space-y-1 ml-7 max-h-48 overflow-y-auto">
                          {progress.result.failed_files.map((filename, idx) => (
                            <li key={idx} className="font-medium">{filename}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {progress.result.details && (
                      <details className="mt-3">
                        <summary className="cursor-pointer text-sm font-medium text-green-700 hover:text-green-800">
                          View full details
                        </summary>
                        <pre className="mt-2 text-xs bg-white p-3 rounded-lg overflow-auto max-h-40 border border-green-200">
                          {JSON.stringify(progress.result.details, null, 2)}
                        </pre>
                      </details>
                    )}
                  </div>
                </div>
              </div>
            )}

            {progress.state === "FAILURE" && (
              <div className="p-4 bg-red-50 border-l-4 border-red-500 rounded-r-lg">
                <div className="flex items-start">
                  <svg className="w-5 h-5 mr-3 mt-0.5 text-red-600 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                  </svg>
                  <div>
                    <p className="font-semibold text-red-800 mb-1">Upload Failed</p>
                    <p className="text-sm text-red-700">{progress.info || "Unknown error"}</p>
                  </div>
                </div>
              </div>
            )}

            {progress.state === "PENDING" && (
              <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg">
                <svg className="animate-spin h-5 w-5 text-blue-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <p className="text-sm text-blue-700">⏳ Waiting for processing to start...</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
