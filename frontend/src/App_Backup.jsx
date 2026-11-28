import {
  ArrowRight,
  BrainCircuit,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  CheckCircle2,
  FileText,
  GraduationCap,
  Menu,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useState } from "react";

function App() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const features = [
    {
      icon: FileText,
      title: "AI Resume Analyzer",
      description:
        "Upload your resume and receive an intelligent analysis of your skills, strengths, and improvement areas.",
      color: "blue",
    },
    {
      icon: Target,
      title: "Smart Job Matching",
      description:
        "Discover jobs and internships that match your skills, qualifications, and career interests.",
      color: "violet",
    },
    {
      icon: BrainCircuit,
      title: "Skill Gap Analysis",
      description:
        "Identify the skills employers require and understand exactly what you need to learn next.",
      color: "emerald",
    },
    {
      icon: TrendingUp,
      title: "Personalized Roadmap",
      description:
        "Follow a personalized learning roadmap designed to help you become job-ready.",
      color: "orange",
    },
    {
      icon: BriefcaseBusiness,
      title: "Application Tracking",
      description:
        "Track your job applications from submission to interview and final selection.",
      color: "pink",
    },
    {
      icon: ChartNoAxesCombined,
      title: "Career Analytics",
      description:
        "Monitor your career readiness, skill progress, and placement opportunities.",
      color: "cyan",
    },
  ];

  const steps = [
    {
      number: "01",
      title: "Upload Your Resume",
      description:
        "Upload your resume and let our intelligent system analyze your profile.",
    },
    {
      number: "02",
      title: "Discover Your Skill Gaps",
      description:
        "Compare your skills against real job requirements and discover what's missing.",
    },
    {
      number: "03",
      title: "Get Matched",
      description:
        "Explore opportunities that align with your skills and career goals.",
    },
    {
      number: "04",
      title: "Become Job-Ready",
      description:
        "Follow your learning roadmap, improve your skills, and track your progress.",
    },
  ];

  const colorClasses = {
    blue: "bg-blue-50 text-blue-600",
    violet: "bg-violet-50 text-violet-600",
    emerald: "bg-emerald-50 text-emerald-600",
    orange: "bg-orange-50 text-orange-600",
    pink: "bg-pink-50 text-pink-600",
    cyan: "bg-cyan-50 text-cyan-600",
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* NAVBAR */}
      <nav className="sticky top-0 z-50 border-b border-slate-100 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          {/* Logo */}
          <a href="#" className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-200">
              <GraduationCap size={25} />
            </div>

            <div>
              <h1 className="text-lg font-bold tracking-tight">
                CareerBridge <span className="text-blue-600">AI</span>
              </h1>
              <p className="text-xs text-slate-500">
                Your career, connected.
              </p>
            </div>
          </a>

          {/* Desktop navigation */}
          <div className="hidden items-center gap-8 md:flex">
            <a
              href="#features"
              className="text-sm font-medium text-slate-600 transition hover:text-blue-600"
            >
              Features
            </a>

            <a
              href="#how-it-works"
              className="text-sm font-medium text-slate-600 transition hover:text-blue-600"
            >
              How it works
            </a>

            <a
              href="#about"
              className="text-sm font-medium text-slate-600 transition hover:text-blue-600"
            >
              About
            </a>
          </div>

          {/* Desktop buttons */}
          <div className="hidden items-center gap-3 md:flex">
            <a
              href="#student-access"
              className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              Student Login
            </a>

            <a
              href="#admin-access"
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-100 transition hover:bg-blue-700"
            >
              Admin Portal
            </a>
          </div>

          {/* Mobile menu button */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="rounded-lg p-2 text-slate-700 md:hidden"
          >
            {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>

        {/* Mobile menu */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-100 bg-white px-6 py-5 md:hidden">
            <div className="flex flex-col gap-4">
              <a href="#features" onClick={() => setMobileMenuOpen(false)}>
                Features
              </a>
              <a
                href="#how-it-works"
                onClick={() => setMobileMenuOpen(false)}
              >
                How it works
              </a>
              <a href="#about" onClick={() => setMobileMenuOpen(false)}>
                About
              </a>
              <a
                href="#student-access"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg bg-blue-600 px-4 py-3 text-center font-semibold text-white"
              >
                Student Portal
              </a>
            </div>
          </div>
        )}
      </nav>

      {/* HERO SECTION */}
      <section className="relative overflow-hidden bg-gradient-to-br from-blue-50 via-white to-indigo-50">
        {/* Background decorations */}
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-blue-200/30 blur-3xl" />
        <div className="absolute -bottom-32 -left-32 h-96 w-96 rounded-full bg-violet-200/30 blur-3xl" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-16 px-6 py-20 md:grid-cols-2 md:py-28">
          {/* Hero content */}
          <div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white px-4 py-2 text-sm font-medium text-blue-700 shadow-sm">
              <Sparkles size={16} />
              AI-Powered Career Intelligence
            </div>

            <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
              Your Skills.
              <br />
              Your Future.
              <br />
              <span className="text-blue-600">Your Opportunity.</span>
            </h1>

            <p className="mt-6 max-w-xl text-lg leading-8 text-slate-600">
              Bridge the gap between education and employment. Discover your
              skill gaps, find matching opportunities, and build a personalized
              path to your dream career.
            </p>

            <div className="mt-8 flex flex-wrap gap-4">
              <a
                href="#student-access"
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 font-semibold text-white shadow-xl shadow-blue-200 transition hover:-translate-y-0.5 hover:bg-blue-700"
              >
                Start Your Journey
                <ArrowRight size={18} />
              </a>

              <a
                href="#features"
                className="rounded-xl border border-slate-200 bg-white px-6 py-3.5 font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Explore Features
              </a>
            </div>

            <div className="mt-8 flex flex-wrap gap-5 text-sm text-slate-500">
              <span className="flex items-center gap-2">
                <CheckCircle2 size={17} className="text-emerald-500" />
                Personalized guidance
              </span>

              <span className="flex items-center gap-2">
                <CheckCircle2 size={17} className="text-emerald-500" />
                Smart job matching
              </span>
            </div>
          </div>

          {/* Hero dashboard preview */}
          <div className="relative mx-auto w-full max-w-lg">
            <div className="rounded-3xl border border-white bg-white p-5 shadow-2xl shadow-blue-100 sm:p-7">
              {/* Dashboard header */}
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-500">Career Dashboard</p>
                  <h3 className="mt-1 text-xl font-bold">Welcome, Student 👋</h3>
                </div>

                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">
                  S
                </div>
              </div>

              {/* Readiness card */}
              <div className="mt-6 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 p-5 text-white">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-blue-100">
                      Career Readiness Score
                    </p>
                    <h2 className="mt-2 text-4xl font-bold">76%</h2>
                    <p className="mt-2 text-sm text-blue-100">
                      You're making great progress!
                    </p>
                  </div>

                  <div className="flex h-24 w-24 items-center justify-center rounded-full border-8 border-white/20">
                    <div className="text-2xl font-bold">76</div>
                  </div>
                </div>
              </div>

              {/* Stats */}
              <div className="mt-5 grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-slate-50 p-4">
                  <FileText className="text-blue-600" size={20} />
                  <p className="mt-3 text-2xl font-bold">1</p>
                  <p className="text-xs text-slate-500">Resume</p>
                </div>

                <div className="rounded-xl bg-slate-50 p-4">
                  <BriefcaseBusiness className="text-violet-600" size={20} />
                  <p className="mt-3 text-2xl font-bold">12</p>
                  <p className="text-xs text-slate-500">Matches</p>
                </div>

                <div className="rounded-xl bg-slate-50 p-4">
                  <Target className="text-emerald-600" size={20} />
                  <p className="mt-3 text-2xl font-bold">4</p>
                  <p className="text-xs text-slate-500">Skill gaps</p>
                </div>
              </div>

              {/* Skill progress */}
              <div className="mt-6">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold">Skill Progress</h4>
                  <span className="text-sm text-slate-500">4 of 6 skills</span>
                </div>

                <div className="mt-4 space-y-4">
                  {[
                    ["Python", 90],
                    ["SQL", 80],
                    ["React", 65],
                  ].map(([skill, progress]) => (
                    <div key={skill}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span className="font-medium">{skill}</span>
                        <span className="text-slate-500">{progress}%</span>
                      </div>

                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-blue-600"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Floating match card */}
            <div className="absolute -left-6 bottom-10 hidden rounded-2xl border border-slate-100 bg-white p-4 shadow-xl sm:block">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  <Zap size={22} />
                </div>

                <div>
                  <p className="text-xs text-slate-500">New Job Match</p>
                  <p className="font-bold">92% Match 🎉</p>
                </div>
              </div>
            </div>

            {/* Floating AI card */}
            <div className="absolute -right-5 -top-5 hidden rounded-xl border border-slate-100 bg-white p-3 shadow-xl sm:block">
              <div className="flex items-center gap-2 text-sm font-semibold text-blue-700">
                <Sparkles size={16} />
                AI Career Assistant
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Your next opportunity awaits!
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* STATS */}
      <section className="border-y border-slate-100 bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-6 py-12 md:grid-cols-4">
          {[
            ["AI-Powered", "Career insights"],
            ["Smart", "Skill analysis"],
            ["Personalized", "Learning paths"],
            ["Real-Time", "Opportunity tracking"],
          ].map(([number, label]) => (
            <div key={label} className="text-center">
              <h3 className="text-2xl font-bold text-blue-600">{number}</h3>
              <p className="mt-2 text-sm text-slate-500">{label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="bg-slate-50 px-6 py-24">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-2xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-100 px-4 py-2 text-sm font-semibold text-blue-700">
              <Sparkles size={16} />
              Platform Features
            </div>

            <h2 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">
              Everything you need to
              <span className="text-blue-600"> launch your career</span>
            </h2>

            <p className="mt-5 leading-7 text-slate-600">
              A smarter career platform designed to help students understand
              their strengths, improve their skills, and find opportunities.
            </p>
          </div>

          <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => {
              const Icon = feature.icon;

              return (
                <div
                  key={feature.title}
                  className="group rounded-2xl border border-slate-200 bg-white p-7 transition duration-300 hover:-translate-y-1 hover:border-blue-200 hover:shadow-xl hover:shadow-blue-50"
                >
                  <div
                    className={`flex h-14 w-14 items-center justify-center rounded-2xl ${colorClasses[feature.color]}`}
                  >
                    <Icon size={27} />
                  </div>

                  <h3 className="mt-5 text-xl font-bold">{feature.title}</h3>

                  <p className="mt-3 leading-7 text-slate-600">
                    {feature.description}
                  </p>

                  <div className="mt-5 flex items-center gap-2 font-semibold text-blue-600 transition group-hover:gap-3">
                    Learn more
                    <ArrowRight size={17} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how-it-works" className="bg-white px-6 py-24">
        <div className="mx-auto max-w-7xl">
          <div className="text-center">
            <p className="font-semibold text-blue-600">Simple Process</p>

            <h2 className="mt-3 text-3xl font-bold sm:text-4xl">
              Your journey to a career starts here
            </h2>

            <p className="mt-5 text-slate-600">
              Four simple steps to transform your profile into opportunities.
            </p>
          </div>

          <div className="mt-16 grid gap-8 md:grid-cols-4">
            {steps.map((step, index) => (
              <div key={step.number} className="relative">
                <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-xl font-bold text-white shadow-lg shadow-blue-100">
                  {step.number}
                </div>

                <h3 className="text-lg font-bold">{step.title}</h3>

                <p className="mt-3 leading-7 text-slate-600">
                  {step.description}
                </p>

                {index !== steps.length - 1 && (
                  <div className="absolute right-0 top-7 hidden h-px w-12 bg-blue-200 lg:block" />
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ABOUT */}
      <section id="about" className="bg-blue-50 px-6 py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-12 md:grid-cols-2">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-blue-700">
              <BrainCircuit size={16} />
              Why CareerBridge AI?
            </div>

            <h2 className="mt-5 text-3xl font-bold leading-tight sm:text-4xl">
              Education is important.
              <br />
              <span className="text-blue-600">Skills open opportunities.</span>
            </h2>

            <p className="mt-5 leading-8 text-slate-600">
              Many students graduate without knowing how their skills align
              with industry expectations. CareerBridge AI helps students
              identify the gap between their current capabilities and their
              career goals.
            </p>

            <div className="mt-6 space-y-3">
              {[
                "Understand your current skills",
                "Discover opportunities that match your profile",
                "Identify the skills employers are looking for",
                "Follow a personalized learning roadmap",
              ].map((item) => (
                <div key={item} className="flex items-center gap-3">
                  <CheckCircle2
                    className="shrink-0 text-emerald-600"
                    size={20}
                  />
                  <span className="text-slate-700">{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl bg-white p-8 shadow-xl shadow-blue-100">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
                <Users size={28} />
              </div>

              <div>
                <h3 className="text-xl font-bold">Built for students</h3>
                <p className="text-slate-500">
                  Designed around career growth
                </p>
              </div>
            </div>

            <div className="mt-8 space-y-5">
              <div className="rounded-xl bg-slate-50 p-5">
                <p className="text-sm font-medium text-slate-500">
                  Current Skills
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {["Python", "SQL", "HTML", "JavaScript"].map((skill) => (
                    <span
                      key={skill}
                      className="rounded-full bg-emerald-100 px-3 py-1 text-sm font-medium text-emerald-700"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-5">
                <p className="text-sm font-medium text-slate-500">
                  Recommended Skills
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {["React", "FastAPI", "Docker", "AWS"].map((skill) => (
                    <span
                      key={skill}
                      className="rounded-full bg-orange-100 px-3 py-1 text-sm font-medium text-orange-700"
                    >
                      + {skill}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-xl bg-blue-600 p-4 text-white">
                <Sparkles size={22} />
                <div>
                  <p className="font-semibold">Your personalized roadmap</p>
                  <p className="text-sm text-blue-100">
                    Start learning skills that matter.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ACCESS SECTION */}
      <section id="student-access" className="px-6 py-24">
        <div className="mx-auto max-w-5xl">
          <div className="text-center">
            <h2 className="text-3xl font-bold sm:text-4xl">
              Start with CareerBridge AI
            </h2>

            <p className="mt-4 text-slate-600">
              Choose your portal to continue.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {/* Student card */}
            <div className="rounded-3xl border border-blue-100 bg-blue-50 p-8">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-white">
                <GraduationCap size={28} />
              </div>

              <h3 className="mt-5 text-2xl font-bold">Student Portal</h3>

              <p className="mt-3 leading-7 text-slate-600">
                Analyze your resume, explore opportunities, track your skill
                development, and build your career roadmap.
              </p>

              <a
                href="#"
                className="mt-7 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white transition hover:bg-blue-700"
              >
                Student Login
                <ArrowRight size={18} />
              </a>
            </div>

            {/* Admin card */}
            <div
              id="admin-access"
              className="rounded-3xl border border-violet-100 bg-violet-50 p-8"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-600 text-white">
                <ShieldCheck size={28} />
              </div>

              <h3 className="mt-5 text-2xl font-bold">Admin Portal</h3>

              <p className="mt-3 leading-7 text-slate-600">
                Manage students, publish jobs and internships, monitor
                applications, and analyze placement activity.
              </p>

              <a
                href="#"
                className="mt-7 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 font-semibold text-white transition hover:bg-violet-700"
              >
                Admin Login
                <ArrowRight size={18} />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="bg-gradient-to-r from-blue-600 to-indigo-700 px-6 py-16">
        <div className="mx-auto max-w-4xl text-center text-white">
          <h2 className="text-3xl font-bold sm:text-4xl">
            Your dream career is closer than you think.
          </h2>

          <p className="mt-5 text-lg text-blue-100">
            Understand your skills. Discover opportunities. Build your future.
          </p>

          <a
            href="#student-access"
            className="mt-8 inline-flex items-center gap-2 rounded-xl bg-white px-7 py-3.5 font-bold text-blue-700 transition hover:bg-blue-50"
          >
            Get Started Today
            <ArrowRight size={18} />
          </a>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="bg-slate-950 px-6 py-10 text-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 sm:flex-row">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600">
              <GraduationCap size={22} />
            </div>

            <div>
              <p className="font-bold">
                CareerBridge <span className="text-blue-400">AI</span>
              </p>
              <p className="text-xs text-slate-400">
                Your career, connected.
              </p>
            </div>
          </div>

          <p className="text-sm text-slate-400">
            © 2026 CareerBridge AI. Built for students, powered by AI.
          </p>
        </div>
      </footer>
    </div>
  );
}

export default App;