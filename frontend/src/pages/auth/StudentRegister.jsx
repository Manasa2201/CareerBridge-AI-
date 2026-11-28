import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";

import { apiRequest, getSession } from "../../lib/api.js";

import {
  GraduationCap,
  Eye,
  EyeOff,
  ArrowLeft,
  User,
  Mail,
  Phone,
  BookOpen,
} from "lucide-react";
import { APP_NAME, PROJECT_TITLE, SHORT_TITLE, usePageTitle } from "../../lib/brand.js";
import PasswordStrength, { passwordProblem } from "../../components/PasswordStrength.jsx";

// Turns "+91 98765 43210" / "098765-43210" / "9876543210" into "9876543210" (same rule as the backend).
const normalizePhone = (value) => {
  let digits = value.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
};

// Form field name -> id of its input box (used to move the cursor to the first mistake).
const FIELD_IDS = {
  fullName: "reg-name", email: "reg-email", phone: "reg-phone", college: "reg-college",
  degree: "reg-degree", graduationYear: "reg-year", password: "reg-password", confirmPassword: "reg-confirm",
};

// Batches from 3 years ago to 4 years ahead, e.g. 2023–2030 in 2026.
const THIS_YEAR = new Date().getFullYear();
const GRADUATION_YEARS = Array.from({ length: 8 }, (_, i) => THIS_YEAR - 3 + i);

function StudentRegister() {
  const navigate = useNavigate();
  usePageTitle("Create Student Account");
  const [alreadyLoggedIn] = useState(() => Boolean(getSession()));
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    phone: "",
    college: "",
    degree: "",
    graduationYear: "",
    password: "",
    confirmPassword: "",
  });

  const [errors, setErrors] = useState({});
  const [success, setSuccess] = useState("");
  const [apiError, setApiError] = useState("");

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData({
      ...formData,
      [name]: value,
    });

    setErrors({
      ...errors,
      [name]: "",
    });

    setSuccess("");
    setApiError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const newErrors = {};

    // Full Name validation
    if (!formData.fullName.trim()) {
      newErrors.fullName = "Full name is required";
    } else if (formData.fullName.trim().length < 2 || !/[A-Za-z]/.test(formData.fullName)) {
      newErrors.fullName = "Please enter your full name";
    }

    // Email validation
    if (!formData.email.trim()) {
      newErrors.email = "Email is required";
    } else if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())
    ) {
      newErrors.email = "Please enter a valid email address";
    }

    // Phone validation
    if (!formData.phone.trim()) {
      newErrors.phone = "Phone number is required";
    } else if (!/^[6-9][0-9]{9}$/.test(normalizePhone(formData.phone))) {
      // Indian mobile numbers have 10 digits and start with 6, 7, 8 or 9 (+91 / 0 in front is allowed).
      newErrors.phone = "Enter a valid 10-digit mobile number (starts with 6, 7, 8 or 9)";
    }

    // College validation
    if (!formData.college.trim()) {
      newErrors.college = "College name is required";
    }

    // Degree validation
    if (!formData.degree) {
      newErrors.degree = "Please select your degree";
    }

    // Graduation year validation
    if (!formData.graduationYear) {
      newErrors.graduationYear = "Please select graduation year";
    }

    // Password validation
    // Same rules as the backend: 8+ characters with letters and a number.
    const passwordError = passwordProblem(formData.password);
    if (passwordError) {
      newErrors.password = passwordError;
    }

    // Confirm Password validation
    if (!formData.confirmPassword) {
      newErrors.confirmPassword = "Please confirm your password";
    } else if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = "Passwords do not match";
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      // Move the cursor to the first field that has a mistake.
      const first = Object.keys(FIELD_IDS).find((key) => newErrors[key]);
      document.getElementById(FIELD_IDS[first])?.focus();
      return;
    }

    // Connect to FastAPI backend
    setLoading(true);
    setApiError("");
    setSuccess("");

    try {
      const data = await apiRequest("POST", "/api/students/register", {
        full_name: formData.fullName.trim(),
        email: formData.email.trim().toLowerCase(),
        phone: normalizePhone(formData.phone), // send the clean 10-digit number
        college: formData.college.trim(),
        degree: formData.degree,
        graduation_year: Number(formData.graduationYear),
        password: formData.password,
      });

      // Account created -> the student must log in with the new email + password (like real websites).
      // The Login page shows a green "Account created" message and fills in the email.
      setSuccess(`Account created successfully! Taking you to the login page…`);
      setTimeout(
        () => navigate("/student-login", { replace: true, state: { registeredEmail: data.email, registeredName: data.full_name } }),
        1200
      );
    } catch (error) {
      setApiError(error.message || "Registration failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (alreadyLoggedIn) {
    return <Navigate to="/student-dashboard" replace />;
  }

  const inputClass =
    "w-full px-4 py-3 rounded-xl border border-slate-200 outline-none focus:ring-4 focus:ring-blue-100 focus:border-blue-500 transition";

  const errorClass = "text-red-500 text-sm mt-1";

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-2xl">

        {/* Back to Home */}
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-slate-600 hover:text-blue-600 mb-8 transition"
        >
          <ArrowLeft size={18} />
          Back to Home
        </Link>

        {/* Registration Card */}
        <div className="bg-white rounded-3xl shadow-xl shadow-blue-100 border border-slate-100 p-8 sm:p-10">

          {/* Logo */}
          <div className="flex justify-center mb-6">
            <div className="w-16 h-16 rounded-2xl bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-200">
              <GraduationCap size={32} />
            </div>
          </div>

          {/* Heading */}
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold text-slate-900">
              Create Student Account
            </h1>

            <p className="text-slate-500 mt-2">
              Join the {SHORT_TITLE} and start tracking your skill gaps
            </p>
          </div>

          {/* Success Message */}
          {success && (
            <div role="status" className="mb-6 rounded-xl bg-green-50 border border-green-200 p-4 text-green-700 text-sm">
              {success}
            </div>
          )}

          {/* API Error Message */}
          {apiError && (
            <div role="alert" className="mb-6 rounded-xl bg-red-50 border border-red-200 p-4 text-red-700 text-sm">
              {apiError}
            </div>
          )}

          {/* Registration Form */}
          <form
            onSubmit={handleSubmit}
            noValidate
            className="grid grid-cols-1 sm:grid-cols-2 gap-5"
          >

            {/* Full Name */}
            <div className="sm:col-span-2">
              <label htmlFor="reg-name" className="block text-sm font-semibold text-slate-700 mb-2">
                Full Name
              </label>

              <div className="relative">
                <User
                  size={18}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  name="fullName"
                  id="reg-name" autoComplete="name" aria-invalid={Boolean(errors.fullName)} aria-describedby={errors.fullName ? "reg-name-error" : undefined}
                  type="text"
                  value={formData.fullName}
                  onChange={handleChange}
                  placeholder="Enter your full name"
                  className={`${inputClass} pl-11`}
                />
              </div>

              {errors.fullName && (
                <p id="reg-name-error" className={errorClass}>{errors.fullName}</p>
              )}
            </div>

            {/* Email */}
            <div>
              <label htmlFor="reg-email" className="block text-sm font-semibold text-slate-700 mb-2">
                Email Address
              </label>

              <div className="relative">
                <Mail
                  size={18}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  name="email"
                  id="reg-email" autoComplete="email" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "reg-email-error" : undefined}
                  type="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="Enter your email"
                  className={`${inputClass} pl-11`}
                />
              </div>

              {errors.email && (
                <p id="reg-email-error" className={errorClass}>{errors.email}</p>
              )}
            </div>

            {/* Phone */}
            <div>
              <label htmlFor="reg-phone" className="block text-sm font-semibold text-slate-700 mb-2">
                Phone Number
              </label>

              <div className="relative">
                <Phone
                  size={18}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  name="phone"
                  id="reg-phone" autoComplete="tel-national" inputMode="tel" aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? "reg-phone-error" : undefined}
                  type="tel"
                  value={formData.phone}
                  onChange={handleChange}
                  placeholder="10-digit mobile number"
                  className={`${inputClass} pl-11`}
                />
              </div>

              {errors.phone && (
                <p id="reg-phone-error" className={errorClass}>{errors.phone}</p>
              )}
            </div>

            {/* College */}
            <div className="sm:col-span-2">
              <label htmlFor="reg-college" className="block text-sm font-semibold text-slate-700 mb-2">
                College / University
              </label>

              <div className="relative">
                <BookOpen
                  size={18}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  name="college"
                  id="reg-college" autoComplete="organization" aria-invalid={Boolean(errors.college)} aria-describedby={errors.college ? "reg-college-error" : undefined}
                  type="text"
                  value={formData.college}
                  onChange={handleChange}
                  placeholder="Enter college name"
                  className={`${inputClass} pl-11`}
                />
              </div>

              {errors.college && (
                <p id="reg-college-error" className={errorClass}>{errors.college}</p>
              )}
            </div>

            {/* Degree */}
            <div>
              <label htmlFor="reg-degree" className="block text-sm font-semibold text-slate-700 mb-2">
                Degree / Course
              </label>

              <select
                name="degree"
                  id="reg-degree" aria-invalid={Boolean(errors.degree)} aria-describedby={errors.degree ? "reg-degree-error" : undefined}
                value={formData.degree}
                onChange={handleChange}
                className={`${inputClass} bg-white`}
              >
                <option value="">Select your course</option>
                <option>B.Tech / B.E</option>
                <option>B.Sc</option>
                <option>BCA</option>
                <option>B.Com</option>
                <option>BBA</option>
                <option>M.Tech / M.E</option>
                <option>M.Sc</option>
                <option>MCA</option>
                <option>MBA</option>
                <option>Other</option>
              </select>

              {errors.degree && (
                <p id="reg-degree-error" className={errorClass}>{errors.degree}</p>
              )}
            </div>

            {/* Graduation Year */}
            <div>
              <label htmlFor="reg-year" className="block text-sm font-semibold text-slate-700 mb-2">
                Graduation Year
              </label>

              <select
                name="graduationYear"
                  id="reg-year" aria-invalid={Boolean(errors.graduationYear)} aria-describedby={errors.graduationYear ? "reg-year-error" : undefined}
                value={formData.graduationYear}
                onChange={handleChange}
                className={`${inputClass} bg-white`}
              >
                <option value="">Select year</option>
                {GRADUATION_YEARS.map((year) => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>

              {errors.graduationYear && (
                <p id="reg-year-error" className={errorClass}>{errors.graduationYear}</p>
              )}
            </div>

            {/* Password */}
            <div>
              <label htmlFor="reg-password" className="block text-sm font-semibold text-slate-700 mb-2">
                Password
              </label>

              <div className="relative">
                <input
                  name="password"
                  id="reg-password" autoComplete="new-password" aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "reg-password-error" : undefined}
                  type={showPassword ? "text" : "password"}
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Create password"
                  className={`${inputClass} pr-12`}
                />

                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-blue-600"
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>

              {errors.password && (
                <p id="reg-password-error" className={errorClass}>{errors.password}</p>
              )}
              {/* Live strength bar + rules (turns green as the student types) */}
              <PasswordStrength password={formData.password} />
            </div>

            {/* Confirm Password */}
            <div>
              <label htmlFor="reg-confirm" className="block text-sm font-semibold text-slate-700 mb-2">
                Confirm Password
              </label>

              <div className="relative">
                <input
                  name="confirmPassword"
                  id="reg-confirm" autoComplete="new-password" aria-invalid={Boolean(errors.confirmPassword)} aria-describedby={errors.confirmPassword ? "reg-confirm-error" : undefined}
                  type={showConfirmPassword ? "text" : "password"}
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  placeholder="Confirm password"
                  className={`${inputClass} pr-12`}
                />

                <button
                  type="button"
                  onClick={() =>
                    setShowConfirmPassword(!showConfirmPassword)
                  }
                  aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-blue-600"
                >
                  {showConfirmPassword ? (
                    <EyeOff size={20} />
                  ) : (
                    <Eye size={20} />
                  )}
                </button>
              </div>

              {errors.confirmPassword && (
                <p id="reg-confirm-error" className={errorClass}>{errors.confirmPassword}</p>
              )}
            </div>

            {/* Submit */}
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={loading || Boolean(success)} // stays disabled after success, so a 2nd click can't send the form again
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-xl shadow-lg shadow-blue-100 transition mt-2"
              >
                {loading ? "Creating Account..." : success ? "Opening login page..." : "Create My Account"}
              </button>
            </div>

          </form>

          {/* Login Link */}
          <div className="text-center mt-7 text-sm text-slate-600">
            Already have an account?{" "}
            <Link
              to="/student-login"
              className="text-blue-600 font-semibold hover:text-blue-700"
            >
              Login
            </Link>
          </div>

        </div>

        {/* Footer */}
        <p className="text-center text-sm text-slate-400 mt-6">
          © {new Date().getFullYear()} {APP_NAME} · {PROJECT_TITLE}
        </p>

      </div>
    </div>
  );
}

export default StudentRegister;