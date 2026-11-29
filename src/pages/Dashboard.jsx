import { useState, useEffect, useCallback, useMemo } from "react";
import { supabase } from "../supabase";
import "../App.css";

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDate(timestamp) {
  if (!timestamp) return "Date unavailable";
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (isNaN(date.getTime())) return "Date unavailable";
  return date.toLocaleString();
}

function formatDueDate(dateString) {
  if (!dateString) return "No due date";
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function mapTask(row) {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description || "",
    priority: row.priority || "Medium",
    dueDate: row.due_date || "",
    completed: Boolean(row.completed),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function Dashboard({ user }) {
  const today = getLocalDateString();
  const [tasks, setTasks] = useState([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("Medium");
  const [dueDate, setDueDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editPriority, setEditPriority] = useState("Medium");
  const [editDueDate, setEditDueDate] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingTaskId, setDeletingTaskId] = useState(null);
  const [togglingTaskId, setTogglingTaskId] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [summary, setSummary] = useState({ totalTasks: 0, completedTasks: 0, pendingTasks: 0 });
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [role, setRole] = useState("student");
  const [roleLoading, setRoleLoading] = useState(true);
  const [adminSummary, setAdminSummary] = useState({ totalTasks: 0, completedTasks: 0, pendingTasks: 0 });
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminTasks, setAdminTasks] = useState([]);
  const [adminTasksLoading, setAdminTasksLoading] = useState(false);
  const [adminTasksError, setAdminTasksError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [taskFilter, setTaskFilter] = useState("All");
  const [calendarMonth, setCalendarMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  );
  const [selectedDate, setSelectedDate] = useState(today);
  const [highlightedTaskId, setHighlightedTaskId] = useState(null);

  // Read the user's role from the protected profiles table.
  useEffect(() => {
    let active = true;
    const checkRole = async () => {
      try {
        const { data, error: profileError } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .single();
        if (profileError) throw profileError;
        if (active) setRole(data?.role || "student");
      } catch (err) {
        if (active) {
          setRole("student");
          setError(`Unable to check user role: ${err.message}`);
        }
      } finally {
        if (active) setRoleLoading(false);
      }
    };
    checkRole();
    return () => { active = false; };
  }, [user.id]);

  const loadStudentTasks = useCallback(async () => {
    const { data, error: taskError } = await supabase
      .from("tasks")
      .select("*")
      .order("created_at", { ascending: false });
    if (taskError) throw taskError;
    setTasks((data || []).map(mapTask));
    setLoading(false);
  }, []);

  const loadAdminTasks = useCallback(async () => {
    setAdminTasksLoading(true);
    setAdminTasksError("");
    try {
      const [{ data: taskRows, error: taskError }, { data: profiles, error: profileError }] = await Promise.all([
        supabase.from("tasks").select("*").order("created_at", { ascending: false }),
        supabase.from("profiles").select("id, email"),
      ]);
      if (taskError) throw taskError;
      if (profileError) throw profileError;
      const emailById = new Map((profiles || []).map((profile) => [profile.id, profile.email]));
      const mapped = (taskRows || []).map((row) => ({
        ...mapTask(row),
        studentEmail: emailById.get(row.user_id) || "Email unavailable",
      }));
      setAdminTasks(mapped);
      setAdminSummary({
        totalTasks: mapped.length,
        completedTasks: mapped.filter((task) => task.completed).length,
        pendingTasks: mapped.filter((task) => !task.completed).length,
      });
    } catch (err) {
      setAdminTasksError(err.message || "Failed to load students' tasks.");
    } finally {
      setAdminTasksLoading(false);
      setAdminLoading(false);
    }
  }, []);

  // Initial task load and live updates. RLS restricts rows to the signed-in user,
  // while administrators can see all rows through the admin SELECT policy.
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        await loadStudentTasks();
      } catch (err) {
        if (active) setError(err.message || "Failed to load tasks.");
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    const channel = supabase
      .channel(`tasks-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () => {
        loadStudentTasks().catch((err) => setError(err.message));
        if (role === "admin") loadAdminTasks();
      })
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [user.id, loadStudentTasks, loadAdminTasks, role]);

  useEffect(() => {
    const completedTasks = tasks.filter((task) => task.completed).length;
    setSummary({
      totalTasks: tasks.length,
      completedTasks,
      pendingTasks: tasks.length - completedTasks,
    });
    setSummaryLoading(loading);
  }, [tasks, loading]);

  useEffect(() => {
    if (!roleLoading && role === "admin") {
      setAdminLoading(true);
      loadAdminTasks();
    }
  }, [role, roleLoading, loadAdminTasks]);

  const refreshSummaries = async () => {
    try {
      await loadStudentTasks();
      if (role === "admin") await loadAdminTasks();
    } catch (err) {
      setError(err.message || "Failed to refresh task summaries.");
    }
  };

  const addTask = async (e) => {
    e.preventDefault();
    setError("");
    if (!title.trim()) return setError("Please enter a task title.");
    if (title.trim().length > 100) return setError("Title must not exceed 100 characters.");
    if (description.length > 500) return setError("Description must not exceed 500 characters.");
    if (!['Low', 'Medium', 'High'].includes(priority)) return setError("Please choose a valid priority.");
    setAdding(true);
    try {
      const { error: insertError } = await supabase.from("tasks").insert({
        user_id: user.id,
        title: title.trim(),
        description: description.trim(),
        priority,
        due_date: dueDate || null,
      });
      if (insertError) throw insertError;
      setTitle(""); setDescription(""); setPriority("Medium"); setDueDate("");
      await refreshSummaries();
    } catch (err) {
      setError(err.message || "Failed to create task.");
    } finally {
      setAdding(false);
    }
  };

  const startEditing = (task) => {
    setEditingTaskId(task.id);
    setEditTitle(task.title);
    setEditDescription(task.description || "");
    setEditPriority(task.priority || "Medium");
    setEditDueDate(task.dueDate || "");
    setError("");
  };

  const cancelEditing = () => {
    setEditingTaskId(null); setEditTitle(""); setEditDescription("");
    setEditPriority("Medium"); setEditDueDate(""); setError("");
  };

  const saveEdit = async (taskId) => {
    setError("");
    if (!editTitle.trim()) return setError("Please enter a task title.");
    if (editTitle.trim().length > 100) return setError("Title must not exceed 100 characters.");
    if (editDescription.length > 500) return setError("Description must not exceed 500 characters.");
    if (!['Low', 'Medium', 'High'].includes(editPriority)) return setError("Please choose a valid priority.");
    setSavingEdit(true);
    try {
      const { error: updateError } = await supabase.from("tasks").update({
        title: editTitle.trim(), description: editDescription.trim(),
        priority: editPriority, due_date: editDueDate || null,
        updated_at: new Date().toISOString(),
      }).eq("id", taskId).eq("user_id", user.id);
      if (updateError) throw updateError;
      cancelEditing();
      await refreshSummaries();
    } catch (err) {
      setError(err.message || "Failed to edit task.");
    } finally {
      setSavingEdit(false);
    }
  };

  const toggleTask = async (taskId) => {
    if (togglingTaskId || deletingTaskId) return;
    setError(""); setTogglingTaskId(taskId);
    try {
      const task = tasks.find((item) => item.id === taskId);
      if (!task) throw new Error("Task not found.");
      const { error: updateError } = await supabase.from("tasks")
        .update({ completed: !task.completed, updated_at: new Date().toISOString() })
        .eq("id", taskId).eq("user_id", user.id);
      if (updateError) throw updateError;
      await refreshSummaries();
    } catch (err) {
      setError(err.message || "Failed to update task.");
    } finally {
      setTogglingTaskId(null);
    }
  };

  const deleteTask = async (taskId) => {
    if (deletingTaskId) return;
    if (!window.confirm("Are you sure you want to delete this task?")) return;
    setError(""); setDeletingTaskId(taskId);
    try {
      const { error: deleteError } = await supabase.from("tasks")
        .delete().eq("id", taskId).eq("user_id", user.id);
      if (deleteError) throw deleteError;
      if (editingTaskId === taskId) cancelEditing();
      await refreshSummaries();
    } catch (err) {
      setError(err.message || "Failed to delete task.");
    } finally {
      setDeletingTaskId(null);
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      setError(signOutError.message || "Failed to log out.");
      setLoggingOut(false);
    }
  };

  const completedCount = tasks.filter((task) => task.completed).length;
  const pendingCount = tasks.filter((task) => !task.completed).length;
  const overdueCount = tasks.filter((task) => task.dueDate && task.dueDate < today && !task.completed).length;
  const progressPercentage = summary.totalTasks > 0
    ? Math.round((summary.completedTasks / summary.totalTasks) * 100)
    : 0;

  const filteredTasks = useMemo(() => tasks.filter((task) => {
    const matchesSearch = (task.title || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
      (task.description || "").toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter = taskFilter === "All" ||
      (taskFilter === "Completed" && task.completed) ||
      (taskFilter === "Pending" && !task.completed);
    return matchesSearch && matchesFilter;
  }), [tasks, searchTerm, taskFilter]);

  const jumpToTask = (taskId) => {
    setSearchTerm(""); setTaskFilter("All"); setHighlightedTaskId(taskId);
  };

  useEffect(() => {
    if (!highlightedTaskId) return;
    const taskElement = document.getElementById(`task-${highlightedTaskId}`);
    if (!taskElement) return;
    taskElement.scrollIntoView({ behavior: "smooth", block: "center" });
    const timeout = setTimeout(() => setHighlightedTaskId(null), 2500);
    return () => clearTimeout(timeout);
  }, [highlightedTaskId, filteredTasks]);

  const calendarYear = calendarMonth.getFullYear();
  const calendarMonthIndex = calendarMonth.getMonth();
  const firstDay = new Date(calendarYear, calendarMonthIndex, 1);
  const daysInMonth = new Date(calendarYear, calendarMonthIndex + 1, 0).getDate();
  const startingDay = (firstDay.getDay() + 6) % 7;
  const calendarCells = [...Array(startingDay).fill(null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)];
  while (calendarCells.length % 7 !== 0) calendarCells.push(null);

  const tasksByDate = useMemo(() => {
    const grouped = {};
    tasks.forEach((task) => {
      if (!task.dueDate) return;
      if (!grouped[task.dueDate]) grouped[task.dueDate] = [];
      grouped[task.dueDate].push(task);
    });
    return grouped;
  }, [tasks]);

  const selectedDateTasks = tasksByDate[selectedDate] || [];
  const changeMonth = (amount) => setCalendarMonth(new Date(calendarYear, calendarMonthIndex + amount, 1));
  const showToday = () => {
    const now = new Date();
    setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedDate(getLocalDateString(now));
  };

  return (
    <div className="app-container">
      <div className="page-container">

        {/* HEADER */}
        <header className="app-header">
          <div className="app-brand">
            <div className="brand-icon">🌷</div>
            <div>
              <div>STUDYSPACE</div>
              <span style={{
                fontSize: "0.75rem",
                color: "var(--text-light)",
                fontWeight: "400"
              }}>
                Your little productivity corner
              </span>
            </div>
          </div>

          <button
            className="secondary-button"
            onClick={handleLogout}
            disabled={loggingOut}
          >
            {loggingOut ? "Logging out..." : "Log Out ↗"}
          </button>
        </header>

        {/* WELCOME */}
        <section className="welcome-section">
          <p className="auth-eyebrow">YOUR PERSONAL WORKSPACE</p>

          <h1>
            Hello, {user.email?.split("@")[0] || "there"}! ✨
          </h1>

          <p>
            A fresh space to organise your tasks and make
            progress one step at a time.
          </p>

          <p style={{ marginTop: "15px", marginBottom: 0 }}>
            <strong>Account:</strong> {user.email}
          </p>

          <p style={{ marginBottom: 0 }}>
            <strong>Role:</strong>{" "}
            {roleLoading ? "Checking..." : role}
          </p>
        </section>

        {/* ADMIN DASHBOARD */}
        {role === "admin" && !roleLoading && (
          <section className="admin-panel">
            <p className="auth-eyebrow">ADMINISTRATOR AREA</p>
            <h2>Administrator Dashboard 👑</h2>
            <p>Overview of tasks across all students.</p>

            {adminLoading ? (
              <p>Loading administrator summary...</p>
            ) : (
              <div className="summary-grid">
                <div className="summary-card">
                  <div className="summary-number">
                    {adminSummary.totalTasks}
                  </div>
                  <p>All Students' Tasks</p>
                </div>

                <div className="summary-card">
                  <div className="summary-number">
                    {adminSummary.completedTasks}
                  </div>
                  <p>Completed</p>
                </div>

                <div className="summary-card">
                  <div className="summary-number">
                    {adminSummary.pendingTasks}
                  </div>
                  <p>Pending</p>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ALL STUDENTS' TASKS - ADMIN ONLY */}
        {role === "admin" && !roleLoading && (
          <section className="app-card" style={{ marginBottom: "32px" }}>
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "12px",
              marginBottom: "18px"
            }}>
              <div>
                <p className="auth-eyebrow">ADMINISTRATOR VIEW</p>
                <h2>All Students' Tasks 📋</h2>
                <p style={{ color: "var(--text-light)", marginBottom: 0 }}>
                  View task details submitted by every student.
                </p>
              </div>

              <button
                type="button"
                className="secondary-button"
                onClick={loadAdminTasks}
                disabled={adminTasksLoading}
              >
                {adminTasksLoading ? "Refreshing..." : "↻ Refresh"}
              </button>
            </div>

            {adminTasksError && (
              <div className="error-message">
                <strong>Unable to load student tasks:</strong>{" "}
                {adminTasksError}
              </div>
            )}

            {adminTasksLoading ? (
              <p>Loading students' tasks...</p>
            ) : adminTasks.length === 0 ? (
              <div style={{
                background: "var(--cream)",
                borderRadius: "14px",
                padding: "22px",
                textAlign: "center"
              }}>
                <div style={{ fontSize: "32px" }}>🌸</div>
                <p style={{ color: "var(--text-light)", marginBottom: 0 }}>
                  No student tasks found.
                </p>
              </div>
            ) : (
              <div style={{ display: "grid", gap: "14px" }}>
                <p style={{
                  color: "var(--text-light)",
                  fontSize: "0.9rem",
                  margin: 0
                }}>
                  Showing {adminTasks.length}{" "}
                  {adminTasks.length === 1 ? "task" : "tasks"} across all students.
                </p>

                {adminTasks.map((task) => (
                  <article
                    key={task.id}
                    className="task-card"
                    style={{ overflowWrap: "anywhere" }}
                  >
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "10px",
                      flexWrap: "wrap",
                      marginBottom: "12px"
                    }}>
                      <span className={`priority-badge priority-${(
                        task.priority || "medium"
                      ).toLowerCase()}`}>
                        {task.priority === "High"
                          ? "⭐ High Priority"
                          : task.priority === "Low"
                          ? "🌱 Low Priority"
                          : "🌷 Medium Priority"}
                      </span>

                      <span className={`status-badge ${
                        task.completed
                          ? "status-completed"
                          : "status-pending"
                      }`}>
                        {task.completed ? "✓ Completed" : "◷ Pending"}
                      </span>
                    </div>

                    <h3 style={{
                      textDecoration: task.completed ? "line-through" : "none",
                      opacity: task.completed ? 0.65 : 1
                    }}>
                      {task.title}
                    </h3>

                    <p style={{ color: "var(--text-light)" }}>
                      {task.description || "No description provided."}
                    </p>

                    <div style={{
                      borderTop: "1px solid var(--border)",
                      paddingTop: "12px",
                      marginTop: "14px",
                      display: "grid",
                      gap: "7px",
                      fontSize: "0.88rem"
                    }}>
                      <p style={{ margin: 0 }}>
                        <strong>Student:</strong> {task.studentEmail}
                      </p>
                      <p style={{ margin: 0 }}>
                        <strong>Due date:</strong> {formatDueDate(task.dueDate)}
                      </p>
                      <p style={{ margin: 0, color: "var(--text-light)" }}>
                        <strong>Created:</strong>{" "}
                        {formatDate(task.createdAt)}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* ERROR */}
        {error && (
          <div className="error-message">
            <strong>Something went wrong:</strong> {error}
          </div>
        )}

        {/* STUDENT SUMMARY */}
        <section style={{ marginBottom: "32px" }}>
          <div style={{ marginBottom: "18px" }}>
            <p className="auth-eyebrow">YOUR PROGRESS</p>
            <h2>My Task Summary 📊</h2>
          </div>

          {summaryLoading ? (
            <p>Loading your summary...</p>
          ) : (
            <>
              <div className="summary-grid">
                <div className="summary-card">
                  <div style={{ fontSize: "25px" }}>📚</div>
                  <div className="summary-number">
                    {summary.totalTasks}
                  </div>
                  <p>Total Tasks</p>
                </div>

                <div className="summary-card">
                  <div style={{ fontSize: "25px" }}>🌿</div>
                  <div className="summary-number">
                    {summary.completedTasks}
                  </div>
                  <p>Completed</p>
                </div>

                <div className="summary-card">
                  <div style={{ fontSize: "25px" }}>🌸</div>
                  <div className="summary-number">
                    {summary.pendingTasks}
                  </div>
                  <p>Pending</p>
                </div>
              </div>

              {/* PROGRESS BAR */}
              <div className="progress-section" style={{
                marginTop: "24px",
                padding: "22px",
                background: "#ffffff",
                border: "1px solid var(--border)",
                borderRadius: "18px",
                boxShadow: "var(--shadow)"
              }}>
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  flexWrap: "wrap",
                  marginBottom: "12px"
                }}>
                  <strong>🌷 Overall Progress</strong>

                  <strong style={{
                    color: "var(--pink-deep)",
                    fontSize: "1.15rem"
                  }}>
                    {progressPercentage}%
                  </strong>
                </div>

                <div
                  role="progressbar"
                  aria-label="Task completion progress"
                  aria-valuenow={progressPercentage}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  style={{
                    width: "100%",
                    height: "14px",
                    background: "var(--lavender)",
                    borderRadius: "20px",
                    overflow: "hidden"
                  }}
                >
                  <div style={{
                    width: `${progressPercentage}%`,
                    height: "100%",
                    background: "var(--pink-dark)",
                    borderRadius: "20px",
                    transition: "width 0.4s ease"
                  }} />
                </div>

                <p style={{
                  color: "var(--text-light)",
                  fontSize: "0.85rem",
                  marginTop: "10px",
                  marginBottom: 0
                }}>
                  {summary.completedTasks} of {summary.totalTasks} tasks completed
                </p>
              </div>
            </>
          )}
        </section>

        {/* CALENDAR */}
        <section className="app-card" style={{ marginBottom: "32px" }}>
          <p className="auth-eyebrow">PLAN YOUR DAYS</p>
          <h2>My Calendar 📅</h2>

          <p style={{ color: "var(--text-light)" }}>
            Select a date to see the tasks you have planned.
          </p>

          {/* CALENDAR NAVIGATION */}
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            flexWrap: "wrap",
            margin: "22px 0"
          }}>
            <button
              type="button"
              className="secondary-button"
              onClick={() => changeMonth(-1)}
              aria-label="Previous month"
            >
              ← Previous
            </button>

            <h3 style={{ margin: 0, textAlign: "center" }}>
              {calendarMonth.toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
              })}
            </h3>

            <button
              type="button"
              className="secondary-button"
              onClick={() => changeMonth(1)}
              aria-label="Next month"
            >
              Next →
            </button>
          </div>

          <div style={{
            display: "flex",
            justifyContent: "center",
            marginBottom: "18px"
          }}>
            <button
              type="button"
              className="primary-button"
              onClick={showToday}
            >
              Today
            </button>
          </div>

          {/* CALENDAR GRID */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
            gap: "5px"
          }}>
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
              (day) => (
                <div
                  key={day}
                  style={{
                    textAlign: "center",
                    padding: "8px 0",
                    fontWeight: "700",
                    fontSize: "0.8rem",
                    color: "var(--pink-deep)"
                  }}
                >
                  {day}
                </div>
              )
            )}

            {calendarCells.map((day, index) => {
              if (!day) {
                return (
                  <div
                    key={`empty-${index}`}
                    style={{ minHeight: "66px" }}
                  />
                );
              }

              const dateString = [
                calendarYear,
                String(calendarMonthIndex + 1).padStart(2, "0"),
                String(day).padStart(2, "0"),
              ].join("-");

              const dayTasks = tasksByDate[dateString] || [];
              const hasTasks = dayTasks.length > 0;
              const isSelected = selectedDate === dateString;
              const isToday = today === dateString;

              return (
                <button
                  type="button"
                  key={dateString}
                  onClick={() => setSelectedDate(dateString)}
                  aria-label={`${dateString}, ${dayTasks.length} tasks`}
                  aria-pressed={isSelected}
                  style={{
                    minWidth: 0,
                    minHeight: "66px",
                    padding: "5px 2px",
                    borderRadius: "12px",
                    border: isToday
                      ? "2px solid var(--pink-dark)"
                      : "1px solid var(--border)",
                    background: isSelected
                      ? "var(--pink-dark)"
                      : hasTasks
                      ? "var(--lavender)"
                      : "#ffffff",
                    color: isSelected ? "#ffffff" : "var(--text-dark)",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "3px",
                    boxShadow: isSelected
                      ? "0 4px 12px rgba(199,125,156,0.2)"
                      : "none",
                    fontWeight: isSelected || isToday ? "700" : "500",
                    fontSize: "0.9rem",
                  }}
                >
                  <span>{day}</span>

                  {hasTasks && (
                    <span style={{
                      fontSize: "0.65rem",
                      lineHeight: 1,
                      color: isSelected ? "#ffffff" : "var(--pink-deep)"
                    }}>
                      ● {dayTasks.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* CALENDAR LEGEND */}
          <div style={{
            display: "flex",
            gap: "16px",
            flexWrap: "wrap",
            marginTop: "20px",
            fontSize: "0.8rem",
            color: "var(--text-light)"
          }}>
            <span>🌷 Selected date</span>
            <span>💜 Date with tasks</span>
            <span>⭕ Today's date</span>
          </div>

          {/* SELECTED DATE TASKS */}
          <div style={{
            borderTop: "1px solid var(--border)",
            marginTop: "24px",
            paddingTop: "22px"
          }}>
            <p className="auth-eyebrow">YOUR SCHEDULE</p>

            <h3>{formatDueDate(selectedDate)}</h3>

            {selectedDateTasks.length === 0 ? (
              <div style={{
                background: "var(--cream)",
                borderRadius: "14px",
                padding: "20px",
                textAlign: "center"
              }}>
                <div style={{ fontSize: "30px" }}>🌸</div>
                <p style={{
                  color: "var(--text-light)",
                  margin: "8px 0 0"
                }}>
                  No tasks scheduled for this day.
                </p>
              </div>
            ) : (
              <div style={{
                display: "grid",
                gap: "12px"
              }}>
                {selectedDateTasks.map((task) => (
                  <button
                    type="button"
                    key={task.id}
                    onClick={() => jumpToTask(task.id)}
                    aria-label={`Find ${task.title} in My Tasks`}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      background: "var(--cream)",
                      border: "1px solid var(--border)",
                      borderRadius: "14px",
                      padding: "15px",
                      color: "var(--text-dark)",
                      boxShadow: "none",
                      transform: "none",
                    }}
                  >
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "10px",
                      flexWrap: "wrap"
                    }}>
                      <strong style={{
                        textDecoration: task.completed
                          ? "line-through"
                          : "none"
                      }}>
                        {task.title}
                      </strong>

                      <span className={`status-badge ${
                        task.completed
                          ? "status-completed"
                          : "status-pending"
                      }`}>
                        {task.completed ? "✓ Completed" : "◷ Pending"}
                      </span>
                    </div>

                    <p style={{
                      color: "var(--text-light)",
                      fontSize: "0.9rem",
                      marginTop: "8px",
                      marginBottom: "8px"
                    }}>
                      {task.description || "No description provided."}
                    </p>

                    <span style={{
                      color: "var(--pink-deep)",
                      fontSize: "0.82rem",
                      fontWeight: "700"
                    }}>
                      View in My Tasks ↓
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* ADD TASK */}
        <section className="app-card" style={{ marginBottom: "32px" }}>
          <p className="auth-eyebrow">PLAN SOMETHING NEW</p>
          <h2>✨ Add a New Task</h2>

          <p style={{ color: "var(--text-light)" }}>
            Write down what you need to get done.
          </p>

          <form onSubmit={addTask} className="form-container">
            <div className="form-group">
              <label htmlFor="taskTitle">Task Title</label>
              <input
                id="taskTitle"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Complete my assignment"
                maxLength={100}
              />
              <span style={{
                fontSize: "0.8rem",
                color: "var(--text-light)"
              }}>
                {title.length}/100 characters
              </span>
            </div>

            <div className="form-group">
              <label htmlFor="taskDescription">Description</label>
              <textarea
                id="taskDescription"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Add a few details about your task..."
                maxLength={500}
                rows={4}
              />
              <span style={{
                fontSize: "0.8rem",
                color: "var(--text-light)"
              }}>
                {description.length}/500 characters
              </span>
            </div>

            <div className="form-group">
              <label htmlFor="taskPriority">Priority</label>
              <select
                id="taskPriority"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                <option value="Low">🌱 Low</option>
                <option value="Medium">🌷 Medium</option>
                <option value="High">⭐ High</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="taskDueDate">Due Date 📅</label>
              <input
                id="taskDueDate"
                type="date"
                value={dueDate}
                min={today}
                onChange={(e) => setDueDate(e.target.value)}
              />
              <span style={{
                fontSize: "0.8rem",
                color: "var(--text-light)"
              }}>
                Optional — choose when this task should be completed.
              </span>
            </div>

            <button
              type="submit"
              className="primary-button"
              disabled={adding}
            >
              {adding ? "Adding your task..." : "+ Add Task"}
            </button>
          </form>
        </section>

        {/* TASK LIST */}
        <section>
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            marginBottom: "20px"
          }}>
            <div>
              <p className="auth-eyebrow">YOUR TO-DO LIST</p>
              <h2>My Tasks 📝</h2>
            </div>

            <span className="status-badge status-pending">
              {tasks.length} {tasks.length === 1 ? "Task" : "Tasks"}
            </span>
          </div>

          <div style={{
            display: "flex",
            gap: "12px",
            flexWrap: "wrap",
            marginBottom: "20px"
          }}>
            <span className="status-badge status-completed">
              ✓ {completedCount} Completed
            </span>

            <span className="status-badge status-pending">
              ◷ {pendingCount} Pending
            </span>

            {overdueCount > 0 && (
              <span className="priority-badge priority-high">
                ⚠ {overdueCount} Overdue
              </span>
            )}
          </div>

          {/* SEARCH AND FILTER */}
          <div className="app-card" style={{ marginBottom: "20px" }}>
            <label htmlFor="taskSearch">🔎 Search your tasks</label>

            <input
              id="taskSearch"
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by task title or description..."
            />

            <div style={{
              display: "flex",
              gap: "10px",
              flexWrap: "wrap",
              marginTop: "18px"
            }}>
              {["All", "Pending", "Completed"].map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setTaskFilter(filter)}
                  className={
                    taskFilter === filter
                      ? "primary-button"
                      : "secondary-button"
                  }
                  aria-pressed={taskFilter === filter}
                >
                  {filter === "All" && "📋 "}
                  {filter === "Pending" && "◷ "}
                  {filter === "Completed" && "✓ "}
                  {filter}
                </button>
              ))}
            </div>
          </div>

          {/* TASK RESULTS */}
          {loading ? (
            <div className="app-card" style={{ textAlign: "center" }}>
              <p>🌷 Loading your tasks...</p>
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="app-card" style={{ textAlign: "center" }}>
              <div style={{ fontSize: "48px", marginBottom: "12px" }}>
                🌸
              </div>

              <h3>
                {tasks.length === 0
                  ? "Your task list is waiting!"
                  : "No matching tasks found"}
              </h3>

              <p style={{ color: "var(--text-light)" }}>
                {tasks.length === 0
                  ? "Add your first task above and start organising your day."
                  : "Try another search term or choose a different filter."}
              </p>

              {tasks.length > 0 && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setSearchTerm("");
                    setTaskFilter("All");
                  }}
                >
                  Clear Search and Filters
                </button>
              )}
            </div>
          ) : (
            <>
              <p style={{
                color: "var(--text-light)",
                marginBottom: "15px"
              }}>
                Showing {filteredTasks.length} of {tasks.length} tasks
              </p>

              <div className="task-list">
                {filteredTasks.map((task) => {
                  const isOverdue =
                    task.dueDate &&
                    task.dueDate < today &&
                    !task.completed;

                  const isHighlighted =
                    highlightedTaskId === task.id;

                  return (
                    <article
                      className="task-card"
                      key={task.id}
                      id={`task-${task.id}`}
                      style={{
                        border: isHighlighted
                          ? "2px solid var(--pink-dark)"
                          : "1px solid var(--border)",
                        boxShadow: isHighlighted
                          ? "0 0 0 5px rgba(199,125,156,0.16), var(--shadow-hover)"
                          : "var(--shadow)",
                        transition: "border 0.25s ease, box-shadow 0.25s ease",
                      }}
                    >
                      {editingTaskId === task.id ? (
                        <>
                          <p className="auth-eyebrow">EDIT TASK</p>
                          <h3>Update your task ✏️</h3>

                          <div className="form-container">
                            <div className="form-group">
                              <label>Task Title</label>
                              <input
                                type="text"
                                value={editTitle}
                                onChange={(e) =>
                                  setEditTitle(e.target.value)
                                }
                                maxLength={100}
                              />
                            </div>

                            <div className="form-group">
                              <label>Description</label>
                              <textarea
                                value={editDescription}
                                onChange={(e) =>
                                  setEditDescription(e.target.value)
                                }
                                maxLength={500}
                                rows={3}
                              />
                            </div>

                            <div className="form-group">
                              <label>Priority</label>
                              <select
                                value={editPriority}
                                onChange={(e) =>
                                  setEditPriority(e.target.value)
                                }
                              >
                                <option value="Low">Low</option>
                                <option value="Medium">Medium</option>
                                <option value="High">High</option>
                              </select>
                            </div>

                            <div className="form-group">
                              <label>Due Date 📅</label>
                              <input
                                type="date"
                                value={editDueDate}
                                onChange={(e) =>
                                  setEditDueDate(e.target.value)
                                }
                              />
                            </div>

                            <button
                              type="button"
                              className="primary-button"
                              onClick={() => saveEdit(task.id)}
                              disabled={savingEdit}
                            >
                              {savingEdit ? "Saving..." : "Save Changes"}
                            </button>

                            <button
                              type="button"
                              className="secondary-button"
                              onClick={cancelEditing}
                              disabled={savingEdit}
                            >
                              Cancel
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "10px",
                            flexWrap: "wrap",
                            marginBottom: "15px"
                          }}>
                            <span className={`priority-badge priority-${(
                              task.priority || "medium"
                            ).toLowerCase()}`}>
                              {task.priority === "High"
                                ? "⭐ High Priority"
                                : task.priority === "Low"
                                ? "🌱 Low Priority"
                                : "🌷 Medium Priority"}
                            </span>

                            <span className={`status-badge ${
                              task.completed
                                ? "status-completed"
                                : "status-pending"
                            }`}>
                              {task.completed
                                ? "✓ Completed"
                                : "◷ Pending"}
                            </span>
                          </div>

                          <h3 style={{
                            textDecoration: task.completed
                              ? "line-through"
                              : "none",
                            opacity: task.completed ? 0.65 : 1,
                            overflowWrap: "anywhere"
                          }}>
                            {task.title}
                          </h3>

                          <p style={{
                            color: "var(--text-light)",
                            overflowWrap: "anywhere"
                          }}>
                            {task.description ||
                              "No description provided."}
                          </p>

                          <p style={{
                            fontSize: "0.85rem",
                            marginTop: "12px",
                            color: "var(--text-light)"
                          }}>
                            📅 Due: {formatDueDate(task.dueDate)}
                          </p>

                          {isOverdue && (
                            <p style={{
                              color: "#a64f5b",
                              fontSize: "0.85rem",
                              fontWeight: "700"
                            }}>
                              ⚠ This task is overdue.
                            </p>
                          )}

                          <div style={{
                            borderTop: "1px solid var(--border)",
                            paddingTop: "14px",
                            marginTop: "18px"
                          }}>
                            <p style={{
                              fontSize: "0.8rem",
                              color: "var(--text-light)",
                              marginBottom: "15px"
                            }}>
                              Created: {formatDate(task.createdAt)}
                            </p>

                            <div style={{
                              display: "flex",
                              gap: "8px",
                              flexWrap: "wrap"
                            }}>
                              <button
                                type="button"
                                className="primary-button"
                                onClick={() => toggleTask(task.id)}
                                disabled={togglingTaskId !== null || deletingTaskId !== null}
                                style={{
                                  flex: "1 1 100%",
                                  opacity: togglingTaskId !== null || deletingTaskId !== null ? 0.65 : 1,
                                  cursor: togglingTaskId !== null || deletingTaskId !== null ? "not-allowed" : "pointer",
                                }}
                              >
                                {togglingTaskId === task.id
                                  ? "Updating..."
                                  : task.completed
                                  ? "↶ Mark as Pending"
                                  : "✓ Mark as Completed"}
                              </button>

                              <button
                                type="button"
                                className="secondary-button"
                                onClick={() => startEditing(task)}
                                style={{ flex: "1" }}
                              >
                                ✏️ Edit
                              </button>

                              <button
                                type="button"
                                className="danger-button"
                                onClick={() => deleteTask(task.id)}
                                disabled={deletingTaskId !== null || togglingTaskId !== null}
                                style={{
                                  flex: "1",
                                  opacity: deletingTaskId !== null || togglingTaskId !== null ? 0.65 : 1,
                                  cursor: deletingTaskId !== null || togglingTaskId !== null ? "not-allowed" : "pointer",
                                }}
                              >
                                {deletingTaskId === task.id
                                  ? "Deleting..."
                                  : "🗑 Delete"}
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* FOOTER */}
        <footer style={{
          textAlign: "center",
          padding: "40px 10px 20px",
          color: "var(--text-light)",
          fontSize: "0.85rem"
        }}>
          <p>Made for your little everyday achievements 🌷</p>
          <p>STUDYSPACE © {new Date().getFullYear()}</p>
        </footer>

      </div>
    </div>
  );
}

export default Dashboard;
