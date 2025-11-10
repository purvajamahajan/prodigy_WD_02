To develop a modern, single-page web application (SPA) that allows administrators to perform CRUD (Create, Read, Update, Delete) operations on employee records. The system is built with secure data handling in mind, ensuring data integrity and user-specific isolation.

Frontend: React (JSX)

Styling: Tailwind CSS (utility classes for responsive, dark-mode design)

Database: Firebase Firestore (Real-time NoSQL database)

Authentication: Firebase Auth (handles user session and provides unique user ID for data security)

Authentication Guard: The application requires authentication (using a provided token or anonymous sign-in) before accessing any data.

Real-Time Data: Employee records are synchronized in real-time using Firestore's onSnapshot listener. Any change made by the user is instantly reflected in the dashboard.
