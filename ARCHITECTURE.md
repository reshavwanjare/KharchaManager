# SkillForge Product Architecture

## 1. System Architecture Overview

SkillForge follows a decoupled Monorepo architecture designed for high scalability, security, and developer ergonomics:

```
                  +-----------------------------------+
                  |      SkillForge Client App        |
                  |  (React 18, Vite, TS, Tailwind)   |
                  +-----------------+-----------------+
                                    |
                    +---------------+---------------+
                    | REST APIs / Bearer JWT        |
                    v                               v
    +---------------+---------------+   +-----------+-------------------+
    |    FastAPI Python Backend     |   |    Supabase Platform          |
    |  - Pydantic Validation        |   |  - Supabase Auth Service      |
    |  - Business & Execution Logic |   |  - PostgreSQL Database        |
    |  - Gemini AI Orchestration    |   |  - Row-Level Security (RLS)   |
    |  - Analytics & Progress Engine|   |  - File Storage Buckets       |
    +---------------+---------------+   +-------------------------------+
                    |
                    v
    +---------------+---------------+
    |       Google Gemini API       |
    |  - Roadmap Personalization    |
    |  - AI Learning Mentor         |
    |  - Anti-Tutorial-Hell Engine  |
    +-------------------------------+
```

---

## 2. Directory Structure

```
kharchaManager/
├── frontend/                     # React + Vite + TypeScript Frontend
│   ├── public/                   # Static assets & favicon
│   ├── src/
│   │   ├── assets/               # Branding, logos, illustrations
│   │   ├── components/           # Reusable UI components
│   │   │   ├── common/           # Buttons, Cards, Inputs, Modals, Badges, Tabs
│   │   │   ├── layout/           # Sidebar, Navbar, Footer, AppLayout
│   │   │   ├── landing/          # 3D Roadmap visualizer, Hero, Problem, Features
│   │   │   ├── onboarding/       # Multi-step onboarding wizard
│   │   │   ├── roadmap/          # Roadmap view, Phase view, Customizer
│   │   │   ├── task/             # Task Workspace (Overview, Resources, Practice, Build)
│   │   │   ├── dashboard/        # Live Progress, Recharts, Contribution Matrix
│   │   │   ├── mentor/           # AI Learning Mentor Chat & Progressive Hints
│   │   │   ├── project/          # Project Lab, Milestones, Portfolio
│   │   │   ├── analytics/        # Anti-Tutorial-Hell metrics, Skill profile
│   │   │   └── settings/         # Profile, Availability, Goals
│   │   ├── context/              # Auth, Demo Mode, Theme Contexts
│   │   ├── hooks/                # Custom React hooks
│   │   ├── lib/                  # Supabase client, API client, Utilities
│   │   ├── services/             # API services for backend endpoints
│   │   ├── types/                # Strict TypeScript interfaces
│   │   ├── App.tsx               # Main Router and Page state
│   │   └── main.tsx              # React entry point
│   ├── package.json
│   ├── tailwind.config.js
│   ├── vite.config.ts
│   └── tsconfig.json
│
├── backend/                      # FastAPI Python Backend
│   ├── app/
│   │   ├── api/                  # API Route Controllers (v1)
│   │   │   ├── auth.py
│   │   │   ├── onboarding.py
│   │   │   ├── assessments.py
│   │   │   ├── roadmaps.py
│   │   │   ├── tasks.py
│   │   │   ├── submissions.py
│   │   │   ├── targets.py
│   │   │   ├── sessions.py
│   │   │   ├── projects.py
│   │   │   ├── analytics.py
│   │   │   ├── mentor.py
│   │   │   └── profile.py
│   │   ├── core/                 # Config, Security, Gemini Client, DB Session
│   │   ├── db/                   # SQLAlchemy Models & Migrations
│   │   ├── schemas/              # Pydantic Schemas for API requests & responses
│   │   ├── services/             # Core business logic engines
│   │   │   ├── roadmap_engine.py # AI & Template roadmap generator
│   │   │   ├── task_engine.py    # Detailed 5-category task generator
│   │   │   ├── analytics_engine.py # Progress, Build Ratio, Anti-Tutorial-Hell
│   │   │   ├── streak_engine.py  # Timezone-aware streak calculator
│   │   │   └── mentor_service.py # Gemini Progressive Hint Mentor
│   │   └── main.py               # FastAPI application entry
│   ├── tests/                    # Pytest backend test suite
│   ├── requirements.txt
│   └── .env.example
│
├── PROJECT_AUDIT.md
├── IMPLEMENTATION_PLAN.md
├── ARCHITECTURE.md
├── CHANGELOG.md
└── README.md
```

---

## 3. Relational Database Schema (Supabase PostgreSQL)

27 normalized tables with primary keys, foreign key constraints, indexes, and RLS policies:

1. `profiles`: Extended user profile (full_name, avatar_url, career_goal, experience_level, study_hours_per_day, timezone).
2. `onboarding_responses`: Saved answers from 7-step onboarding.
3. `roadmaps`: Master roadmaps (title, career_goal, target_date, status, is_active, template_id).
4. `roadmap_stages`: Phases within roadmaps (stage_order, title, description, estimated_hours).
5. `learning_tasks`: 5-category tasks (learning, practice, build, revision, assessment).
6. `task_objectives`: Granular learning objectives for tasks.
7. `task_resources`: Verified learning materials & links.
8. `task_exercises`: Practice problems with test cases, constraints, and hints.
9. `task_submissions`: User submitted code, GitHub links, notes, and verification state.
10. `task_status_history`: Audit trail of task status transitions.
11. `targets`: Long-term, monthly, weekly, and daily target items.
12. `study_sessions`: Timed study blocks (type: learning, practice, build, revision; elapsed_minutes, notes).
13. `projects`: Portfolio projects in Project Lab (title, difficulty, status, github_url, demo_url).
14. `project_milestones`: Project development milestones & deliverables.
15. `skills`: Master taxonomy of technical skills.
16. `user_skills`: User skill mastery scores calculated from verifiable activity evidence.
17. `assessments`: Conceptual & code skill evaluation tests.
18. `assessment_questions`: Questions, multiple-choice options, code snippets.
19. `assessment_results`: Student submission scores and weak concept identifiers.
20. `activity_logs`: Timed activity stream for contribution calendar.
21. `achievements`: System badge taxonomy.
22. `user_achievements`: Badges unlocked by student execution.
23. `learning_schedules`: Timezone-aware daily schedule blocks.
24. `notifications`: In-app alerts for deadlines and streak warnings.
25. `weekly_reviews`: Automated weekly reviews & AI summary reports.
26. `ai_conversations`: Chat sessions with Gemini Mentor.
27. `ai_messages`: Context-aware message logs with hint level tracking (Levels 1-5).

---

## 4. Key Calculation Formulas

1. **Roadmap Completion Rate (%)** = `(Completed Tasks / Total Tasks) * 100`
2. **Build Ratio (%)** = `(Implementation Minutes / (Learning Minutes + Implementation Minutes)) * 100`
3. **Anti-Tutorial-Hell Alert Trigger:** Triggered when Build Ratio < 35% over any 7-day period with > 5 total hours logged.
4. **Skill Proficiency Score (%)**: Evidence-weighted average:
   - Assessments (30%)
   - Practice Exercises Passed (30%)
   - Completed Projects (40%)
   *(Watching tutorials adds 0% to skill proficiency score)*.
