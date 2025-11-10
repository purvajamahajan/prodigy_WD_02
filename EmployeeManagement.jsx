import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import { 
    getAuth, 
    signInAnonymously, 
    signInWithCustomToken,
    onAuthStateChanged
} from 'firebase/auth';
import { 
    getFirestore, 
    collection, 
    onSnapshot, 
    addDoc, 
    doc, 
    updateDoc, 
    deleteDoc, 
    query, 
    where, 
    orderBy 
} from 'firebase/firestore';
import { Trash2, Edit2, UserPlus, LogOut, Loader, X, AlertTriangle } from 'lucide-react';

// --- Global Variables (Provided by Canvas Environment) ---
// IMPORTANT: These variables are assumed to be available in the execution environment.
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;
// --- End Global Variables ---

// Ensure the App component is the default export
export default function App() {
    // --- State Management ---
    const [db, setDb] = useState(null);
    const [auth, setAuth] = useState(null);
    const [userId, setUserId] = useState(null);
    const [isAuthReady, setIsAuthReady] = useState(false);
    const [employees, setEmployees] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [currentEmployee, setCurrentEmployee] = useState(null); // Employee being edited
    const [modalMode, setModalMode] = useState('add'); // 'add' or 'edit'

    // Form State (for modal)
    const [name, setName] = useState('');
    const [position, setPosition] = useState('');
    const [salary, setSalary] = useState('');

    // --- Firebase Initialization and Authentication ---
    useEffect(() => {
        if (Object.keys(firebaseConfig).length === 0) {
            setError('Firebase configuration is missing. Cannot run database operations.');
            setIsLoading(false);
            return;
        }

        try {
            const firebaseApp = initializeApp(firebaseConfig);
            const firestoreDb = getFirestore(firebaseApp);
            const firebaseAuth = getAuth(firebaseApp);
            
            // Set logging level for debugging
            firestoreDb.settings({ logLevel: 'debug' });

            setDb(firestoreDb);
            setAuth(firebaseAuth);

            // 1. Listen for auth state changes
            const unsubscribeAuth = onAuthStateChanged(firebaseAuth, async (user) => {
                if (user) {
                    setUserId(user.uid);
                } else {
                    // Sign in if token is available or anonymously as a fallback
                    try {
                        if (initialAuthToken) {
                            const userCredential = await signInWithCustomToken(firebaseAuth, initialAuthToken);
                            setUserId(userCredential.user.uid);
                        } else {
                            const userCredential = await signInAnonymously(firebaseAuth);
                            setUserId(userCredential.user.uid);
                        }
                    } catch (e) {
                        setError(`Authentication failed: ${e.message}`);
                        setUserId('guest-' + crypto.randomUUID());
                    }
                }
                setIsAuthReady(true);
            });

            return () => unsubscribeAuth();
        } catch (e) {
            setError(`Failed to initialize Firebase: ${e.message}`);
            setIsLoading(false);
        }
    }, []);

    // --- Firestore Data Fetching (Real-time Listener) ---
    useEffect(() => {
        // Guard Clause: Don't run before auth is ready and user ID is determined
        if (!isAuthReady || !db || !userId) return;

        // Path for private user data: /artifacts/{appId}/users/{userId}/employees
        const employeesCollectionPath = `artifacts/${appId}/users/${userId}/employees`;
        const employeesCollection = collection(db, employeesCollectionPath);
        
        // IMPORTANT: Firestore queries should avoid orderBy() for simple use cases
        // to prevent requiring index creation. We will sort data client-side.
        const q = query(employeesCollection);

        setIsLoading(true);

        // Set up real-time listener
        const unsubscribeSnapshot = onSnapshot(q, (snapshot) => {
            const employeeList = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            
            // Client-side sorting by name
            employeeList.sort((a, b) => a.name.localeCompare(b.name));
            
            setEmployees(employeeList);
            setIsLoading(false);
        }, (err) => {
            console.error("Firestore data fetch error:", err);
            setError("Failed to fetch employee data. Check console for details.");
            setIsLoading(false);
        });

        // Clean up the listener when the component unmounts or dependencies change
        return () => unsubscribeSnapshot();
    }, [db, userId, isAuthReady]);

    // --- CRUD Functions ---

    const getCollectionRef = useCallback(() => {
        if (!db || !userId) {
            setError("Database not ready. Please try again.");
            return null;
        }
        const employeesCollectionPath = `artifacts/${appId}/users/${userId}/employees`;
        return collection(db, employeesCollectionPath);
    }, [db, userId]);


    const handleSave = async (e) => {
        e.preventDefault();
        const employeesCollection = getCollectionRef();
        if (!employeesCollection) return;
        
        if (!name || !position || !salary || isNaN(parseFloat(salary))) {
            showMessageBox('Please fill in all fields correctly (Salary must be a number).', true);
            return;
        }

        const employeeData = { 
            name, 
            position, 
            salary: parseFloat(salary), 
            createdAt: new Date().toISOString() 
        };

        try {
            if (modalMode === 'add') {
                await addDoc(employeesCollection, employeeData);
                showMessageBox('Employee added successfully!');
            } else if (modalMode === 'edit' && currentEmployee) {
                const docRef = doc(employeesCollection, currentEmployee.id);
                // Only update fields that are editable
                await updateDoc(docRef, { 
                    name: employeeData.name,
                    position: employeeData.position,
                    salary: employeeData.salary
                });
                showMessageBox('Employee updated successfully!');
            }
            // Close modal and reset form
            closeModal();
        } catch (e) {
            console.error("Error saving employee: ", e);
            showMessageBox(`Failed to save employee: ${e.message}`, true);
        }
    };
    
    const handleDelete = async (id, name) => {
        if (!window.confirm(`Are you sure you want to delete the record for ${name}?`)) {
            return;
        }
        
        const employeesCollection = getCollectionRef();
        if (!employeesCollection) return;

        try {
            const docRef = doc(employeesCollection, id);
            await deleteDoc(docRef);
            showMessageBox(`Employee '${name}' deleted.`);
        } catch (e) {
            console.error("Error deleting employee: ", e);
            showMessageBox(`Failed to delete employee: ${e.message}`, true);
        }
    };

    // --- Modal Handlers ---

    const openAddModal = () => {
        setName('');
        setPosition('');
        setSalary('');
        setCurrentEmployee(null);
        setModalMode('add');
        setIsModalOpen(true);
    };

    const openEditModal = (employee) => {
        setName(employee.name);
        setPosition(employee.position);
        setSalary(employee.salary.toString());
        setCurrentEmployee(employee);
        setModalMode('edit');
        setIsModalOpen(true);
    };

    const closeModal = () => {
        setIsModalOpen(false);
        setCurrentEmployee(null);
        hideMessageBox();
    };

    // --- UI/Message Handling ---

    const [message, setMessage] = useState(null);
    const [isMessageError, setIsMessageError] = useState(false);
    
    const showMessageBox = (text, isError = false) => {
        setMessage(text);
        setIsMessageError(isError);
        // Automatically clear message after 5 seconds
        setTimeout(() => hideMessageBox(), 5000);
    };

    const hideMessageBox = () => {
        setMessage(null);
        setIsMessageError(false);
    };

    const handleLogout = () => {
        if (auth) {
            // Note: Firebase SignOut will trigger onAuthStateChanged, which
            // will then sign the user back in anonymously if the token is null.
            // This effectively 'resets' the session, but keeps the app functional.
            auth.signOut();
            setEmployees([]);
            showMessageBox("Logged out successfully. Reloading state.", false);
        }
    }
    
    // --- Render Logic ---

    if (!isAuthReady || isLoading) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-gray-900 text-white">
                <Loader className="w-8 h-8 animate-spin mr-2" />
                <p>Loading application and authenticating...</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex flex-col items-center justify-center min-h-screen bg-red-900 text-red-100 p-8">
                <AlertTriangle className="w-10 h-10 mb-4" />
                <h2 className="text-xl font-bold mb-2">Application Error</h2>
                <p className="text-center">{error}</p>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-900 text-gray-100 p-4 sm:p-8">
            <header className="flex flex-col sm:flex-row justify-between items-center mb-6 border-b border-gray-700 pb-4">
                <h1 className="text-4xl font-extrabold text-blue-400 mb-3 sm:mb-0">
                    Employee Management System
                </h1>
                <div className="flex items-center space-x-4">
                    <span className="text-sm font-mono bg-gray-800 p-2 rounded-lg text-gray-500 hidden sm:block">
                        User ID: {userId}
                    </span>
                    <button 
                        onClick={handleLogout}
                        className="flex items-center px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-medium rounded-lg transition"
                    >
                        <LogOut className="w-4 h-4 mr-2" /> Log Out
                    </button>
                </div>
            </header>

            {/* Message Box */}
            {message && (
                <div 
                    className={`fixed top-4 right-4 z-50 p-4 rounded-lg shadow-2xl transition-opacity duration-300 ${isMessageError ? 'bg-red-600' : 'bg-green-600'} text-white flex items-center justify-between w-full max-w-sm`}
                    role="alert"
                >
                    <p>{message}</p>
                    <button onClick={hideMessageBox} className="ml-4 p-1 rounded-full hover:bg-white/20">
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            <div className="mb-6 flex justify-end">
                <button 
                    onClick={openAddModal}
                    className="flex items-center px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition shadow-lg shadow-blue-500/50"
                >
                    <UserPlus className="w-5 h-5 mr-2" /> Add New Employee
                </button>
            </div>

            {/* Employee Table */}
            <div className="bg-gray-800 rounded-xl shadow-xl overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-700">
                    <thead className="bg-gray-700">
                        <tr>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">Name</th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">Position</th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">Salary</th>
                            <th className="px-6 py-3 text-right text-xs font-medium text-gray-300 uppercase tracking-wider">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-700">
                        {employees.length === 0 ? (
                            <tr>
                                <td colSpan="4" className="px-6 py-4 text-center text-gray-400">
                                    No employee records found. Click "Add New Employee" to get started!
                                </td>
                            </tr>
                        ) : (
                            employees.map((employee) => (
                                <tr key={employee.id} className="hover:bg-gray-700 transition duration-150">
                                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-white">{employee.name}</td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-400">{employee.position}</td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-green-400 font-mono">
                                        ${employee.salary.toFixed(2)}
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-2">
                                        <button
                                            onClick={() => openEditModal(employee)}
                                            className="text-blue-400 hover:text-blue-300 p-2 rounded-full hover:bg-gray-600 transition"
                                            title="Edit"
                                        >
                                            <Edit2 className="w-5 h-5" />
                                        </button>
                                        <button
                                            onClick={() => handleDelete(employee.id, employee.name)}
                                            className="text-red-400 hover:text-red-300 p-2 rounded-full hover:bg-gray-600 transition"
                                            title="Delete"
                                        >
                                            <Trash2 className="w-5 h-5" />
                                        </button>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Add/Edit Modal */}
            {isModalOpen && (
                <div className="fixed inset-0 bg-black bg-opacity-70 z-50 flex items-center justify-center p-4" onClick={closeModal}>
                    <div 
                        className="bg-gray-800 rounded-xl shadow-2xl w-full max-w-lg p-6 sm:p-8 space-y-6 transform transition-all duration-300 scale-100"
                        onClick={(e) => e.stopPropagation()} // Prevent closing when clicking inside modal
                    >
                        <div className="flex justify-between items-center border-b border-gray-700 pb-4">
                            <h3 className="text-2xl font-bold text-blue-400">
                                {modalMode === 'add' ? 'Add New Employee' : 'Edit Employee'}
                            </h3>
                            <button onClick={closeModal} className="text-gray-400 hover:text-white p-1 rounded-full hover:bg-gray-700 transition">
                                <X className="w-6 h-6" />
                            </button>
                        </div>
                        
                        <form onSubmit={handleSave} className="space-y-4">
                            <div>
                                <label htmlFor="modal-name" className="block text-sm font-medium text-gray-300">Employee Name</label>
                                <input
                                    id="modal-name"
                                    type="text"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    className="w-full mt-1 p-3 bg-gray-900 border border-gray-700 rounded-lg text-white focus:ring-blue-500 focus:border-blue-500"
                                    required
                                />
                            </div>
                            <div>
                                <label htmlFor="modal-position" className="block text-sm font-medium text-gray-300">Position</label>
                                <input
                                    id="modal-position"
                                    type="text"
                                    value={position}
                                    onChange={(e) => setPosition(e.target.value)}
                                    className="w-full mt-1 p-3 bg-gray-900 border border-gray-700 rounded-lg text-white focus:ring-blue-500 focus:border-blue-500"
                                    required
                                />
                            </div>
                            <div>
                                <label htmlFor="modal-salary" className="block text-sm font-medium text-gray-300">Salary (USD)</label>
                                <input
                                    id="modal-salary"
                                    type="number"
                                    step="0.01"
                                    value={salary}
                                    onChange={(e) => setSalary(e.target.value)}
                                    className="w-full mt-1 p-3 bg-gray-900 border border-gray-700 rounded-lg text-white focus:ring-blue-500 focus:border-blue-500"
                                    required
                                />
                            </div>
                            
                            <button 
                                type="submit"
                                className="w-full py-3 bg-green-600 hover:bg-green-700 text-white font-bold rounded-lg transition shadow-md shadow-green-500/50"
                            >
                                {modalMode === 'add' ? 'Create Record' : 'Save Changes'}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}