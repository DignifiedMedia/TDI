import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { useAuth } from "../auth/AuthProvider";

type Course = { id: string; title: string; slug: string; description: string | null; level: string; price_kobo: number; duration_minutes: number; cover_path: string | null };
type Enrollment = { id: string; course_id: string; status: string; completed_at: string | null };
type Module = { id: string; title: string; description: string | null; position: number };
type Lesson = { id: string; module_id: string; title: string; lesson_type: string; duration_minutes: number; position: number; is_preview: boolean };
type Progress = { lesson_id: string; status: string; progress_percent: number };

export function StudentHome() {
  const { user } = useAuth();
  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [selected, setSelected] = useState<Course | null>(null);
  const [modules, setModules] = useState<Module[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [courseResult, enrollmentResult] = await Promise.all([
        supabase.from("courses").select("id,title,slug,description,level,price_kobo,duration_minutes,cover_path").eq("brand","institute").eq("status","published").order("created_at",{ascending:false}),
        supabase.from("enrollments").select("id,course_id,status,completed_at").eq("student_id",user.id).neq("status","cancelled")
      ]);
      if (courseResult.error) throw courseResult.error;
      if (enrollmentResult.error) throw enrollmentResult.error;
      setCourses(courseResult.data ?? []);
      setEnrollments(enrollmentResult.data ?? []);
    } catch (e) { Alert.alert("Unable to load learning", e instanceof Error ? e.message : "Please retry."); }
    finally { setLoading(false); }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  async function openCourse(course: Course) {
    setSelected(course); setBusy(true);
    try {
      const supabase = getSupabaseClient();
      const { data: moduleRows, error: moduleError } = await supabase.from("course_modules").select("id,title,description,position").eq("course_id",course.id).order("position");
      if (moduleError) throw moduleError;
      const ids = (moduleRows ?? []).map(x => x.id);
      const { data: lessonRows, error: lessonError } = ids.length ? await supabase.from("lessons").select("id,module_id,title,lesson_type,duration_minutes,position,is_preview").in("module_id",ids).order("position") : { data: [], error: null };
      if (lessonError) throw lessonError;
      setModules(moduleRows ?? []); setLessons(lessonRows ?? []);
      const enrollment = enrollments.find(x => x.course_id === course.id && x.status === "active");
      if (enrollment) {
        const { data: progressRows, error: progressError } = await supabase.from("lesson_progress").select("lesson_id,status,progress_percent").eq("enrollment_id",enrollment.id).eq("student_id",user?.id);
        if (progressError) throw progressError;
        setProgress(progressRows ?? []);
      } else setProgress([]);
    } catch (e) { Alert.alert("Course unavailable", e instanceof Error ? e.message : "Please retry."); setSelected(null); }
    finally { setBusy(false); }
  }

  async function enroll(course: Course) {
    if (!user) return;
    setBusy(true);
    try {
      const { error } = await getSupabaseClient().from("enrollments").insert({ course_id: course.id, student_id: user.id, status: course.price_kobo === 0 ? "active" : "pending", enrolled_at: course.price_kobo === 0 ? new Date().toISOString() : null });
      if (error) throw error;
      if (course.price_kobo > 0) Alert.alert("Enrollment requested", "This course requires payment. The institute will provide the secure payment step before access is activated.");
      else Alert.alert("You're enrolled", "Your course is now in My Learning.");
      await load();
    } catch (e) { Alert.alert("Enrollment failed", e instanceof Error ? e.message : "Please retry."); }
    finally { setBusy(false); }
  }

  async function markComplete(lesson: Lesson) {
    const enrollment = enrollments.find(x => x.course_id === selected?.id && x.status === "active");
    if (!user || !enrollment) return Alert.alert("Enrollment required", "Enroll in this course to record lesson progress.");
    setBusy(true);
    try {
      const supabase = getSupabaseClient();
      const { data: existing, error: lookupError } = await supabase.from("lesson_progress")
        .select("id").eq("enrollment_id", enrollment.id).eq("lesson_id", lesson.id).maybeSingle();
      if (lookupError) throw lookupError;
      const patch = { status: "completed", progress_percent: 100, completed_at: new Date().toISOString() };
      const result = existing
        ? await supabase.from("lesson_progress").update(patch).eq("id", existing.id).eq("student_id", user.id)
        : await supabase.from("lesson_progress").insert({ ...patch, enrollment_id: enrollment.id, lesson_id: lesson.id, student_id: user.id });
      if (result.error) throw result.error;
      setProgress(old => [...old.filter(x => x.lesson_id !== lesson.id), { lesson_id: lesson.id, status: "completed", progress_percent: 100 }]);
    } catch (e) { Alert.alert("Progress not saved", e instanceof Error ? e.message : "Please retry."); }
    finally { setBusy(false); }
  }

  async function signOut() { await getSupabaseClient().auth.signOut(); }
  const money = (kobo: number) => kobo === 0 ? "Free" : new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN",maximumFractionDigits:0}).format(kobo/100);
  const enrolledIds = new Set(enrollments.map(x => x.course_id));
  const completedCount = progress.filter(x => x.status === "completed").length;

  return <SafeAreaView style={s.page}>
    <View style={s.header}><View><Text style={s.brand}>TDI</Text><Text style={s.subbrand}>THE DIGNIFIED INSTITUTE</Text></View><Pressable onPress={signOut}><Text style={s.signout}>Sign out</Text></Pressable></View>
    <ScrollView contentContainerStyle={s.content}>
      {selected ? <>
        <Pressable onPress={() => setSelected(null)}><Text style={s.back}>← ALL COURSES</Text></Pressable>
        <Text style={s.heading}>{selected.title}</Text><Text style={s.copy}>{selected.description || "Your learning journey starts here."}</Text>
        <View style={s.progressCard}><Text style={s.progressNumber}>{completedCount}</Text><Text style={s.cardText}>Lessons completed in this course</Text></View>
        {busy ? <ActivityIndicator color="#C6A15B"/> : modules.map(module => <View key={module.id} style={s.module}><Text style={s.moduleTitle}>{module.title}</Text>{lessons.filter(x=>x.module_id===module.id).map(lesson => {
          const done = progress.some(x=>x.lesson_id===lesson.id && x.status==="completed");
          return <View key={lesson.id} style={s.lesson}><View style={{flex:1}}><Text style={s.lessonTitle}>{lesson.title}</Text><Text style={s.lessonMeta}>{lesson.lesson_type.toUpperCase()} · {lesson.duration_minutes} MIN {lesson.is_preview ? "· PREVIEW" : ""}</Text></View>{done ? <Text style={s.done}>DONE</Text> : <Pressable disabled={busy} onPress={()=>void markComplete(lesson)}><Text style={s.mark}>Mark complete</Text></Pressable>}</View>;
        })}</View>)}
      </> : <>
        <Text style={s.eyebrow}>LEARN · GROW · LEAD</Text><Text style={s.heading}>Your learning, elevated.</Text><Text style={s.copy}>Explore practical courses, continue your lessons and track your progress with The Dignified Institute.</Text>
        <View style={s.stats}><View style={s.stat}><Text style={s.statValue}>{enrollments.filter(x=>x.status==="active").length}</Text><Text style={s.statLabel}>ACTIVE COURSES</Text></View><View style={s.stat}><Text style={s.statValue}>{enrollments.filter(x=>x.status==="completed").length}</Text><Text style={s.statLabel}>COMPLETED</Text></View></View>
        <View style={s.sectionHead}><Text style={s.section}>My learning</Text><Pressable onPress={()=>void load()}><Text style={s.refresh}>Refresh</Text></Pressable></View>
        {enrollments.length===0 ? <Text style={s.empty}>You haven't enrolled in a course yet.</Text> : enrollments.map(enrollment => { const course=courses.find(x=>x.id===enrollment.course_id); return course ? <Pressable key={enrollment.id} style={s.course} onPress={()=>void openCourse(course)}><Text style={s.courseTitle}>{course.title}</Text><Text style={s.meta}>{enrollment.status.toUpperCase()} · {course.level.replace("_"," ")}</Text></Pressable> : null; })}
        <Text style={s.section}>Explore courses</Text>
        {loading ? <ActivityIndicator color="#C6A15B"/> : courses.length===0 ? <Text style={s.empty}>New courses will appear here when the institute publishes them.</Text> : courses.map(course => <View key={course.id} style={s.course}><Text style={s.courseTitle}>{course.title}</Text><Text style={s.meta}>{course.level.replace("_"," ").toUpperCase()} · {course.duration_minutes} MINUTES · {money(course.price_kobo)}</Text><Text style={s.copy}>{course.description || "A practical learning experience from TDI."}</Text><Pressable disabled={busy || enrolledIds.has(course.id)} style={s.button} onPress={()=>void enroll(course)}><Text style={s.buttonText}>{enrolledIds.has(course.id) ? "Already enrolled" : course.price_kobo===0 ? "Enroll for free" : "Request enrollment"}</Text></Pressable></View>)}
      </>}
    </ScrollView>
  </SafeAreaView>;
}
const s=StyleSheet.create({
 page:{flex:1,backgroundColor:"#F7F7F5"},header:{height:68,paddingHorizontal:22,flexDirection:"row",alignItems:"center",justifyContent:"space-between",backgroundColor:"#FFF",borderBottomWidth:1,borderBottomColor:"#E6E8EB"},brand:{fontSize:22,fontWeight:"900",letterSpacing:3,color:"#17243D"},subbrand:{fontSize:8,letterSpacing:2,color:"#9A7B42",marginTop:3},signout:{fontSize:12,fontWeight:"700",color:"#8D6B36"},content:{padding:22,paddingBottom:60},eyebrow:{fontSize:10,letterSpacing:2,color:"#9A7B42",fontWeight:"800"},heading:{fontSize:30,lineHeight:37,color:"#17243D",fontWeight:"700",marginTop:12},copy:{fontSize:13,lineHeight:21,color:"#737B87",marginTop:8},stats:{flexDirection:"row",gap:12,marginTop:22},stat:{flex:1,backgroundColor:"#17243D",padding:18,borderRadius:14},statValue:{fontSize:25,fontWeight:"800",color:"#C6A15B"},statLabel:{fontSize:9,letterSpacing:1,color:"#E4E8EF",marginTop:6},sectionHead:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginTop:28},section:{fontSize:19,fontWeight:"700",color:"#17243D",marginTop:28,marginBottom:12},refresh:{color:"#9A7B42",fontWeight:"700"},empty:{padding:18,backgroundColor:"#FFF",borderWidth:1,borderColor:"#E2E5E9",borderRadius:13,color:"#737B87",fontSize:13},course:{backgroundColor:"#FFF",borderWidth:1,borderColor:"#E2E5E9",borderRadius:15,padding:18,marginTop:12},courseTitle:{fontSize:16,fontWeight:"800",color:"#17243D"},meta:{fontSize:10,letterSpacing:1,color:"#9A7B42",fontWeight:"700",marginTop:8},button:{alignSelf:"flex-start",backgroundColor:"#17243D",paddingHorizontal:16,paddingVertical:11,borderRadius:9,marginTop:14},buttonText:{color:"#FFF",fontSize:12,fontWeight:"700"},back:{fontSize:10,letterSpacing:1.5,color:"#9A7B42",fontWeight:"800"},progressCard:{backgroundColor:"#17243D",borderRadius:14,padding:18,marginVertical:18},progressNumber:{fontSize:30,fontWeight:"800",color:"#C6A15B"},cardText:{fontSize:12,color:"#FFF",marginTop:3},module:{backgroundColor:"#FFF",borderRadius:14,padding:15,marginBottom:12,borderWidth:1,borderColor:"#E2E5E9"},moduleTitle:{fontSize:15,fontWeight:"800",color:"#17243D",marginBottom:8},lesson:{paddingVertical:12,borderTopWidth:1,borderTopColor:"#ECEEF0",flexDirection:"row",alignItems:"center",gap:12},lessonTitle:{fontSize:13,fontWeight:"600",color:"#263247"},lessonMeta:{fontSize:9,color:"#8B929C",letterSpacing:.7,marginTop:5},done:{fontSize:10,color:"#287A56",fontWeight:"800"},mark:{fontSize:10,color:"#9A7B42",fontWeight:"800"}});
