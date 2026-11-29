
import { useState, useEffect } from "react";

import { signOut } from "firebase/auth";

import {
  collection,
  query,
  where,
  onSnapshot
} from "firebase/firestore";

import { httpsCallable } from "firebase/functions";

import { auth, db, functions } from "../firebase";

export default function Dashboard({ user }) {
  const [tasks, setTasks] = useState([]);
  const [title, setTitle] = useState("");

  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");

  // LISTEN TO THIS STUDENT'S TASKS
  useEffect(() => {
    if (!user?.uid) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    const q = query(
      collection(db, "tasks"),
      where("uid", "==", user.uid)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const taskList = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data()
        }));

        console.log("Tasks received:", snapshot.size);
        console.log("Task list:", taskList);

        setTasks(taskList);
        setLoading(false);
        setError("");
      },
      (error) => {
        console.error("Firestore listener error:", error);

        setError(error.message);
        setLoading(false);
      }
    );

    return () => unsubscribe();

  }, [user?.uid]);

  // ADD TASK
  const addTask = async () => {
    const trimmedTitle = title.trim();

    if (!trimmedTitle) {
      alert("Please enter a task.");
      return;
    }

    try {
      setAdding(true);
      setError("");

      const createTask = httpsCallable(
        functions,
        "createTask"
      );

      await createTask({
        title: trimmedTitle
      });

      setTitle("");

      console.log("Task created successfully.");

    } catch (error) {
      console.error("Add task error:", error);
      setError(error.message);
      alert("Unable to add task: " + error.message);

    } finally {
      setAdding(false);
    }
  };

  // TOGGLE TASK
  const toggleTask = async (taskId) => {
    try {
      setError("");

      const toggle = httpsCallable(
        functions,
        "toggleTask"
      );

      await toggle({ taskId });

    } catch (error) {
      console.error("Toggle task error:", error);
      setError(error.message);
      alert("Unable to update task: " + error.message);
    }
  };

  // DELETE TASK
  const deleteTask = async (taskId) => {
    const confirmed = window.confirm(
      "Are you sure you want to delete this task?"
    );

    if (!confirmed) return;

    try {
      setError("");

      const remove = httpsCallable(
        functions,
        "deleteTask"
      );

      await remove({ taskId });

    } catch (error) {
      console.error("Delete task error:", error);
      setError(error.message);
      alert("Unable to delete task: " + error.message);
    }
  };

  // LOGOUT
  const logout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout error:", error);
      alert("Unable to logout: " + error.message);
    }
  };

  return (
    <main style={{ padding: "30px" }}>

      <h1>Student Dashboard</h1>

      <p>Welcome, {user.email}</p>

      <button onClick={logout}>
        Logout
      </button>

      <hr />

      <h2>My Tasks</h2>

      {/* ADD TASK INPUT */}
      <div style={{ marginBottom: "20px" }}>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !adding) {
              addTask();
            }
          }}
          placeholder="Enter task"
          disabled={adding}
        />

        <button
          onClick={addTask}
          disabled={adding || !title.trim()}
        >
          {adding ? "Adding..." : "Add Task"}
        </button>

      </div>

      {/* ERROR MESSAGE */}
      {error && (
        <p style={{ color: "red" }}>
          Error: {error}
        </p>
      )}

      {/* LOADING */}
      {loading && (
        <p>Loading tasks...</p>
      )}

      {/* TASK COUNT */}
      {!loading && (
        <p>
          Total Tasks: {tasks.length}
        </p>
      )}

      {/* EMPTY TASK LIST */}
      {!loading && tasks.length === 0 && (
        <p>No tasks yet. Add your first task!</p>
      )}

      {/* DISPLAY TASKS */}
      {!loading && tasks.map((task) => (

        <div
          key={task.id}
          style={{
            border: "1px solid gray",
            padding: "12px",
            marginBottom: "10px",
            borderRadius: "5px"
          }}
        >

          <p>
            <strong>{task.title}</strong>
          </p>

          <p>
            Status: {task.completed
              ? "Completed"
              : "Pending"}
          </p>

          <button
            onClick={() => toggleTask(task.id)}
          >
            Toggle
          </button>

          <button
            onClick={() => deleteTask(task.id)}
          >
            Delete
          </button>

        </div>

      ))}

    </main>
  );
}
