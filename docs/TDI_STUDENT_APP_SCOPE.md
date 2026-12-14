# TDI Student App — Product Scope

## Product boundary
TDI is a learning product for students. Photography booking, galleries, studio chat and Dignified Coins belong to the separate Dignified Media customer app.

## Student journeys
1. Discover published courses and view descriptions, level, duration and price.
2. Create an account or sign in with email or Google.
3. Enroll in free courses immediately; paid-course enrollment remains pending until the trusted payment flow confirms payment.
4. Open course modules and lessons, resume learning, and record lesson completion.
5. Access downloadable course materials through the authenticated `course-material-access` function. Material URLs are short-lived.
6. Track active/completed courses and lesson progress.
7. Receive course announcements and support from the institute.
8. View certificates only after server-side course completion and staff approval.

## Learner experience
- Home dashboard: active learning, completion summary and recently accessed courses.
- Course catalogue: published courses only, filters by level and topic.
- Course detail: overview, module outline, lesson previews, price and enrollment state.
- Learning player: article/video/assignment/resource lesson types, saved progress and next lesson.
- My learning: active, pending and completed enrollments.
- Materials: authenticated short-lived access; never expose bucket paths.
- Account: profile, security, help and sign out.

## Staff operations
- Institute staff create and publish courses, modules, lessons and course materials.
- Institute staff review paid enrollments, student support and completion exceptions.
- Certificates are generated only from verified completion state; clients cannot self-issue credentials.

## Data model already present in the connected TDI Supabase project
`courses`, `course_modules`, `lessons`, `enrollments`, `lesson_progress`, and `course_materials`. Existing material access is handled by the authenticated `course-material-access` Edge Function.

## Release gates
- Verify enrollment RLS, progress write policies and duplicate-progress constraints.
- Implement trusted paid-course checkout and webhook confirmation before activating paid enrollments.
- Add lesson content player, video resume, assignment submission/review, announcements, certificates and student support.
- Test on physical Android devices and verify course-material authorization with both enrolled and non-enrolled accounts.
