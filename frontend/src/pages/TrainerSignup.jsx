import React, { useState, useEffect } from "react";
import { trainerSignup } from "../api";
import gisulLogo from "../assets/gisul purple.png";
import authImage from "../assets/auth.png";

export default function TrainerSignup({ onSignupSuccess }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [countdown, setCountdown] = useState(2);

  useEffect(() => {
    if (success && countdown > 0) {
      const timer = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            onSignupSuccess();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);

      return () => clearInterval(timer);
    }
  }, [success]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    if (password.length > 72) {
      setError("Password must be less than 72 characters");
      return;
    }

    setLoading(true);
    try {
      const res = await trainerSignup(name, email, password);
      if (res.status === "Trainer registered successfully") {
        setSuccess(true);
        setCountdown(2);
      } else {
        setError(res.detail || "Signup failed");
        setLoading(false);
      }
    } catch (err) {
      setError("Signup failed. Please try again.");
      setLoading(false);
    }
  }

  if (success) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-purple-50 to-purple-100 relative">
        <div className="absolute top-0 left-0 p-6 md:p-8 z-10">
          <img 
            src={gisulLogo} 
            alt="GISUL Logo" 
            className="h-12 md:h-16 w-auto"
          />
        </div>
        <div className="flex items-center justify-center min-h-screen px-4 py-8 md:py-12">
          <div className="bg-white shadow-lg rounded-2xl p-8 md:p-12 w-full max-w-lg text-center border border-gray-100 animate-fade-in-success">
            {}
            <div className="mb-6 flex justify-center">
              <div className="relative">
                <div className="inline-flex items-center justify-center w-24 h-24 rounded-full bg-gradient-to-br from-green-400 to-green-600 shadow-lg animate-scale-in">
                  <svg className="w-12 h-12 text-white animate-checkmark" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                {}
                <div className="absolute inset-0 rounded-full bg-green-400 animate-ripple"></div>
                <div className="absolute inset-0 rounded-full bg-green-400 animate-ripple-delay"></div>
              </div>
            </div>

            {}
            <h2 className="text-3xl md:text-4xl font-bold mb-3 animate-slide-up" style={{ color: "#5D4B8B" }}>
              Signup Successful!
            </h2>
            <p className="text-lg text-gray-600 mb-6 animate-slide-up-delay">
              Your account has been created successfully
            </p>

            {}
            <div className="mb-6">
              <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-purple-500 to-purple-600 rounded-full animate-progress"
                  style={{ width: `${((2 - countdown) / 2) * 100}%` }}
                ></div>
              </div>
            </div>

            {}
            <div className="space-y-2">
              <p className="text-sm text-gray-500 animate-pulse">
                Redirecting to login page in <span className="font-bold text-purple-600">{countdown}</span> {countdown === 1 ? 'second' : 'seconds'}...
              </p>
              <button
                onClick={onSignupSuccess}
                className="mt-4 px-6 py-2.5 rounded-lg text-white font-semibold transition-all duration-300 transform hover:scale-105 hover:shadow-lg"
                style={{ backgroundColor: "#5D4B8B" }}
              >
                Continue to Login
              </button>
            </div>
          </div>
        </div>

        {}
        <style>{`
          @keyframes fadeInSuccess {
            from {
              opacity: 0;
              transform: scale(0.9);
            }
            to {
              opacity: 1;
              transform: scale(1);
            }
          }
          
          @keyframes scaleIn {
            from {
              transform: scale(0);
            }
            to {
              transform: scale(1);
            }
          }
          
          @keyframes checkmark {
            0% {
              stroke-dashoffset: 100;
            }
            100% {
              stroke-dashoffset: 0;
            }
          }
          
          @keyframes ripple {
            0% {
              transform: scale(1);
              opacity: 0.6;
            }
            100% {
              transform: scale(1.5);
              opacity: 0;
            }
          }
          
          @keyframes slideUp {
            from {
              opacity: 0;
              transform: translateY(20px);
            }
            to {
              opacity: 1;
              transform: translateY(0);
            }
          }
          
          @keyframes progress {
            from {
              width: 0%;
            }
            to {
              width: 100%;
            }
          }
          
          .animate-fade-in-success {
            animation: fadeInSuccess 0.5s ease-out;
          }
          
          .animate-scale-in {
            animation: scaleIn 0.6s cubic-bezier(0.68, -0.55, 0.265, 1.55);
          }
          
          .animate-checkmark {
            animation: checkmark 0.6s ease-out 0.3s both;
            stroke-dasharray: 100;
            stroke-dashoffset: 100;
          }
          
          .animate-ripple {
            animation: ripple 2s ease-out infinite;
          }
          
          .animate-ripple-delay {
            animation: ripple 2s ease-out 1s infinite;
          }
          
          .animate-slide-up {
            animation: slideUp 0.6s ease-out 0.4s both;
          }
          
          .animate-slide-up-delay {
            animation: slideUp 0.6s ease-out 0.6s both;
          }
          
          .animate-progress {
            animation: progress 2s linear;
          }
        `}</style>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 to-purple-100 relative">
      {}
      <div className="absolute top-0 left-0 p-6 md:p-8 z-10">
        <img 
          src={gisulLogo} 
          alt="GISUL Logo" 
          className="h-12 md:h-16 w-auto"
        />
      </div>

      {}
      <div className="flex items-center justify-center min-h-screen px-4 py-8 md:py-12">
        <div className="flex items-center justify-center w-full max-w-7xl gap-10 md:gap-12 lg:gap-16">
          {}
          <div className="hidden md:flex justify-end w-1/2 animate-fade-in -ml-10 md:-ml-12">
            <div className="flex items-center justify-center">
              <img 
                src={authImage} 
                alt="Authentication" 
                className="h-[500px] md:h-[600px] lg:h-[650px] w-auto object-contain"
              />
            </div>
          </div>

          {}
          <div className="flex flex-col items-center justify-center w-full md:w-1/2 animate-fade-in-delay">
            <form 
              onSubmit={handleSubmit} 
              className="bg-white shadow-lg rounded-2xl p-6 md:p-8 w-full max-w-md min-w-[350px] border border-gray-100"
              style={{ 
                boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)"
              }}
            >
              {}
              <div className="text-center mb-8">
                <div className="inline-flex items-center justify-center w-16 h-16 rounded-full mb-4" style={{ backgroundColor: "#5D4B8B" }}>
                  <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                  </svg>
                </div>
                <h1 
                  className="text-2xl md:text-3xl font-bold mb-2" 
                  style={{ color: "#5D4B8B" }}
                >
                  Trainer Signup
                </h1>
                <p className="text-sm md:text-base text-gray-600">
                  Create your trainer account
                </p>
              </div>

              {}
              {error && (
                <div className="mb-4 p-3 bg-red-50 border-l-4 border-red-500 text-red-700 rounded-r text-sm animate-shake flex items-center gap-2">
                  <svg className="w-5 h-5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                  </svg>
                  <span>{error}</span>
                </div>
              )}

              {}
              <div className="space-y-5">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Full Name
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <svg className="h-5 w-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                    </div>
                    <input
                      type="text"
                      className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all"
                      placeholder="Enter your full name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Email Address
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <svg className="h-5 w-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-9 9m4.5-1.206a8.959 8.959 0 01-4.5 1.207" />
                      </svg>
                    </div>
                    <input
                      type="email"
                      className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all"
                      placeholder="Enter your email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Password
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <svg className="h-5 w-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                      </svg>
                    </div>
                    <input
                      type="password"
                      className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <svg className="h-5 w-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                      </svg>
                    </div>
                    <input
                      type="password"
                      className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-all"
                      placeholder="Confirm your password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </div>

              {}
              <button
                type="submit"
                disabled={loading}
                className="w-full mt-6 py-3.5 rounded-lg text-white font-semibold transition-all duration-300 transform hover:scale-[1.02] hover:shadow-lg active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed disabled:transform-none"
                style={{ 
                  backgroundColor: loading ? "#7a6a9a" : "#5D4B8B",
                }}
                onMouseEnter={(e) => {
                  if (!loading) {
                    e.target.style.backgroundColor = "#4a3a6f";
                  }
                }}
                onMouseLeave={(e) => {
                  if (!loading) {
                    e.target.style.backgroundColor = "#5D4B8B";
                  }
                }}
              >
                {loading ? (
                  <>
                    <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    <span>Signing up...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                    </svg>
                    <span>Sign Up</span>
                  </>
                )}
              </button>

              {}
              <div className="text-center mt-6">
                <p className="text-sm text-gray-600">
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={onSignupSuccess}
                    className="font-semibold hover:underline transition"
                    style={{ color: "#5D4B8B" }}
                  >
                    Login
                  </button>
                </p>
              </div>
            </form>
          </div>
        </div>
      </div>

      {}
      <style>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          10%, 30%, 50%, 70%, 90% { transform: translateX(-5px); }
          20%, 40%, 60%, 80% { transform: translateX(5px); }
        }
        
        .animate-fade-in {
          animation: fadeIn 0.6s ease-out;
        }
        
        .animate-fade-in-delay {
          animation: fadeIn 0.8s ease-out 0.2s both;
        }
        
        .animate-shake {
          animation: shake 0.5s ease-in-out;
        }
      `}</style>
    </div>
  );
}

