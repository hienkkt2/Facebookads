import React, { useState, useEffect } from 'react';
import ReactPlayer from 'react-player';
import { Play, Plus, Trash2, Layout, Video, ChevronRight, Settings, ExternalLink, LogIn, LogOut, User } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { 
  collection, 
  query, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  deleteDoc, 
  doc, 
  setDoc,
  getDocFromServer,
  serverTimestamp 
} from 'firebase/firestore';
import { auth, db, signInWithGoogle } from './lib/firebase';
import { handleFirestoreError, OperationType } from './lib/firestore-errors';

// Helper for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface Lesson {
  id: string;
  title: string;
  youtubeUrl: string;
  description?: string;
  order: number;
}

const ADMIN_EMAIL = 'doanhienrocker@gmail.com';

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAdminMode, setIsAdminMode] = useState(false);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [loading, setLoading] = useState(true);
  
  // States for adding new lesson
  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [zaloNumber, setZaloNumber] = useState('');
  const [newZaloNumber, setNewZaloNumber] = useState('');

  // States for student management
  const [students, setStudents] = useState<{id: string, email: string}[]>([]);
  const [newStudentEmail, setNewStudentEmail] = useState('');
  const [isAuthorized, setIsAuthorized] = useState(false);

  const isActualAdmin = user?.email?.toLowerCase().trim() === ADMIN_EMAIL;

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
      // Auto-switch to admin mode if admin logs in
      if (currentUser?.email?.toLowerCase().trim() === ADMIN_EMAIL) {
        setIsAdminMode(true);
      }
    });

    return () => unsubscribeAuth();
  }, []);

  // Check if user is a valid student
  useEffect(() => {
    if (!user) {
      setIsAuthorized(false);
      return;
    }
    if (isActualAdmin) {
      setIsAuthorized(true);
      return;
    }
    
    // Check in students collection
    const checkStudent = async () => {
      try {
        const studentDoc = await getDocFromServer(doc(db, 'students', user.email!.toLowerCase().trim()));
        setIsAuthorized(studentDoc.exists());
      } catch (error) {
        console.error("Auth check error:", error);
        setIsAuthorized(false);
      }
    };
    checkStudent();
  }, [user, isActualAdmin]);

  // Fetch Lessons
  useEffect(() => {
    if (!user) {
      setLessons([]);
      return;
    }

    // Admin always sees lessons, students only if authorized
    if (!isActualAdmin && !isAuthorized) {
      setLessons([]);
      return;
    }

    const q = query(collection(db, 'lessons'), orderBy('order', 'asc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const lessonData: Lesson[] = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as Lesson));
      setLessons(lessonData);
      
      // Auto-select first lesson if none selected
      if (lessonData.length > 0 && !activeLesson) {
        setActiveLesson(lessonData[0]);
      }
    }, (error) => {
      console.error("Fetch lessons error:", error);
      handleFirestoreError(error, OperationType.LIST, 'lessons');
    });

    return () => unsubscribe();
  }, [user, isActualAdmin, isAuthorized]); // Safe dependency array

  // Fetch Students (Admin only)
  useEffect(() => {
    if (!isActualAdmin) return;

    const unsubscribe = onSnapshot(collection(db, 'students'), (snapshot) => {
      setStudents(snapshot.docs.map(d => ({ id: d.id, email: d.data().email })));
    });

    return () => unsubscribe();
  }, [isActualAdmin]);

  // Fetch Zalo Settings
  useEffect(() => {
    const unsubscribe = onSnapshot(doc(db, 'settings', 'general'), (doc) => {
      if (doc.exists()) {
        const val = doc.data().zaloNumber || '';
        setZaloNumber(val);
        setNewZaloNumber(val);
      }
    });
    return () => unsubscribe();
  }, []);

  const handleAddLesson = async () => {
    if (!newTitle || !newUrl) {
      alert("Vui lòng nhập tiêu đề và link YouTube");
      return;
    }
    
    setIsSaving(true);
    setSuccessMsg('');
    try {
      await addDoc(collection(db, 'lessons'), {
        title: newTitle.trim(),
        youtubeUrl: newUrl.trim(),
        description: newDesc.trim() || "",
        order: lessons.length + 1,
        createdAt: serverTimestamp(),
      });
      setNewTitle('');
      setNewUrl('');
      setNewDesc('');
      setSuccessMsg('Đã lưu bài giảng thành công!');
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (error) {
      console.error("Save error:", error);
      alert("Lỗi khi lưu: " + (error instanceof Error ? error.message : "Hãy kiểm tra quyền admin"));
      handleFirestoreError(error, OperationType.CREATE, 'lessons');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteLesson = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'lessons', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `lessons/${id}`);
    }
  };

  const handleAddStudent = async () => {
    if (!newStudentEmail) return;
    try {
      // Use email as ID for easy existence check
      await setDoc(doc(db, 'students', newStudentEmail.toLowerCase().trim()), {
        email: newStudentEmail.toLowerCase().trim(),
        addedAt: serverTimestamp()
      });
      setNewStudentEmail('');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'students');
    }
  };

  const handleDeleteStudent = async (email: string) => {
    try {
      await deleteDoc(doc(db, 'students', email));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `students/${email}`);
    }
  };

  const handleUpdateSettings = async () => {
    try {
      await setDoc(doc(db, 'settings', 'general'), {
        zaloNumber: newZaloNumber.trim()
      }, { merge: true });
      setSuccessMsg('Đã cập nhật số Zalo!');
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/general');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC]">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1E293B] font-sans">
      {/* Header */}
      <header className="bg-white border-b border-[#E2E8F0] px-6 py-4 flex justify-between items-center sticky top-0 z-10 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="bg-blue-600 p-2 rounded-lg text-white">
            <Layout size={24} />
          </div>
          <h1 className="font-display font-bold text-xl tracking-tight text-slate-900">FB Ads Academy</h1>
        </div>
        
        <div className="flex items-center gap-4">
          {user ? (
            <div className="flex items-center gap-4">
              {isActualAdmin && (
                <button 
                  onClick={() => setIsAdminMode(!isAdminMode)}
                  className={cn(
                    "flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold transition-all shadow-md",
                    isAdminMode 
                      ? "bg-slate-800 text-white hover:bg-slate-900" 
                      : "bg-orange-500 text-white hover:bg-orange-600 shadow-orange-200"
                  )}
                >
                  {isAdminMode ? <Play size={18} /> : <Settings size={18} />}
                  {isAdminMode ? "Xem chế độ học viên" : "Vào trang Quản lý"}
                </button>
              )}
              <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg">
                <User size={16} className={cn("text-slate-400", isActualAdmin && "text-orange-500")} />
                <span className="text-sm font-medium text-slate-600 hidden sm:inline">
                  {user.email} {isActualAdmin && "(Admin)"}
                </span>
                <button 
                  onClick={() => auth.signOut()}
                  className="ml-2 text-slate-400 hover:text-red-500 transition-colors"
                  title="Đăng xuất"
                >
                  <LogOut size={16} />
                </button>
              </div>
            </div>
          ) : (
            <button 
              onClick={signInWithGoogle}
              className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-bold shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all"
            >
              <LogIn size={18} />
              Đăng nhập học viên
            </button>
          )}
        </div>
      </header>

      <main className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 p-6">
        {!user ? (
          <div className="lg:col-span-12 flex flex-col items-center justify-center py-20 text-center">
            <div className="bg-white p-10 rounded-3xl border border-slate-200 shadow-xl max-w-lg w-full">
              <div className="w-20 h-20 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-6">
                <Video size={40} />
              </div>
              <h2 className="font-display text-2xl font-bold mb-4">Chào mừng bạn đến với Khoá học</h2>
              <p className="text-slate-500 mb-8 leading-relaxed">
                Vui lòng đăng nhập bằng tài khoản Google để truy cập tất cả bài giảng và tài liệu học tập của chúng tôi.
              </p>
              <button 
                onClick={signInWithGoogle}
                className="w-full flex items-center justify-center gap-3 px-8 py-4 bg-blue-600 text-white rounded-2xl font-bold text-lg shadow-xl shadow-blue-100 hover:bg-blue-700 transform active:scale-[0.98] transition-all"
              >
                <LogIn size={20} />
                Bắt đầu học ngay
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Main Content Area */}
            <div className={cn(
              "lg:col-span-8 space-y-6",
              isAdminMode && "lg:col-span-12"
            )}>
              {isAdminMode ? (
                <div className="space-y-8">
                  {/* Lesson Management */}
                  <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 shadow-sm">
                    <h2 className="font-display text-2xl font-bold mb-6 flex items-center gap-2">
                      <Plus className="text-blue-600" />
                      Thêm bài học mới
                    </h2>
                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-semibold mb-1 text-[#64748B]">Tên bài học</label>
                        <input 
                          type="text" 
                          value={newTitle}
                          onChange={(e) => setNewTitle(e.target.value)}
                          placeholder="Ví dụ: Cách setup pixel Facebook"
                          className="w-full px-4 py-3 rounded-xl border border-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all font-medium"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold mb-1 text-[#64748B]">Link YouTube</label>
                        <input 
                          type="text" 
                          value={newUrl}
                          onChange={(e) => setNewUrl(e.target.value)}
                          placeholder="https://youtube.com/watch?v=..."
                          className="w-full px-4 py-3 rounded-xl border border-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all font-medium"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold mb-1 text-[#64748B]">Mô tả bài học</label>
                        <textarea 
                          value={newDesc}
                          onChange={(e) => setNewDesc(e.target.value)}
                          placeholder="Tóm tắt nội dung chính..."
                          className="w-full px-4 py-3 rounded-xl border border-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all font-medium min-h-[100px]"
                        />
                      </div>
                      <button 
                        onClick={handleAddLesson}
                        disabled={isSaving}
                        className={cn(
                          "w-full text-white py-4 rounded-xl font-bold text-lg transition-all shadow-lg",
                          isSaving ? "bg-gray-400 cursor-not-allowed" : "bg-blue-600 hover:bg-blue-700 shadow-blue-200"
                        )}
                      >
                        {isSaving ? "Đang xử lý..." : "Lưu bài giảng"}
                      </button>
                      {successMsg && (
                        <div className="mt-2 text-center text-green-600 font-bold animate-bounce">
                          {successMsg}
                        </div>
                      )}
                    </div>

                    <div className="mt-10 pt-10 border-t border-slate-100">
                      <h3 className="text-xl font-bold mb-6">Danh sách bài học hiện có ({lessons.length})</h3>
                      <div className="space-y-3">
                        {lessons.map((lesson) => (
                          <div key={lesson.id} className="flex items-center justify-between p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl group hover:border-blue-400 transition-all">
                            <div className="flex items-center gap-4">
                              <div className="bg-white w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center font-bold text-blue-600">
                                {lesson.order}
                              </div>
                              <div>
                                <p className="font-bold">{lesson.title}</p>
                                <p className="text-sm text-gray-500 truncate max-w-md">{lesson.youtubeUrl}</p>
                              </div>
                            </div>
                            <button 
                              onClick={() => handleDeleteLesson(lesson.id)}
                              className="p-2 text-gray-400 hover:text-red-500 transition-colors"
                            >
                              <Trash2 size={20} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* App Settings Management */}
                  <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 shadow-sm">
                    <h2 className="font-display text-2xl font-bold mb-6 flex items-center gap-2">
                      <Settings className="text-blue-600" />
                      Cấu hình hệ thống
                    </h2>
                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-semibold mb-1 text-[#64748B]">Số điện thoại Zalo hỗ trợ</label>
                        <div className="flex gap-3">
                          <input 
                            type="text" 
                            value={newZaloNumber}
                            onChange={(e) => setNewZaloNumber(e.target.value)}
                            placeholder="Ví dụ: 0987654321"
                            className="flex-grow px-4 py-3 rounded-xl border border-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all font-medium"
                          />
                          <button 
                            onClick={handleUpdateSettings}
                            className="bg-slate-800 text-white px-6 rounded-xl font-bold hover:bg-slate-900 transition-all"
                          >
                            Cập nhật
                          </button>
                        </div>
                        <p className="mt-2 text-xs text-slate-400 italic">* Số này sẽ hiển thị ở nút "Liên hệ Zalo" của học viên.</p>
                      </div>
                    </div>
                  </div>

                  {/* Student Management */}
                  <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 shadow-sm">
                    <h2 className="font-display text-2xl font-bold mb-6 flex items-center gap-2">
                      <User className="text-blue-600" />
                      Quản lý danh sách học viên
                    </h2>
                    <p className="text-slate-500 mb-6 text-sm">Chỉ những học viên có email trong danh sách này mới có thể xem video. Hãy thêm email khách hàng sau khi họ thanh toán.</p>
                    
                    <div className="flex gap-3 mb-8">
                      <input 
                        type="email" 
                        value={newStudentEmail}
                        onChange={(e) => setNewStudentEmail(e.target.value)}
                        placeholder="Nhập email học viên (ví dụ: hocvien@gmail.com)"
                        className="flex-grow px-4 py-3 rounded-xl border border-[#E2E8F0] focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all font-medium"
                      />
                      <button 
                        onClick={handleAddStudent}
                        className="bg-blue-600 text-white px-6 rounded-xl font-bold hover:bg-blue-700 transition-all"
                      >
                        Thêm học viên
                      </button>
                    </div>

                    <div className="space-y-2">
                      <h4 className="font-bold text-sm text-slate-400 uppercase tracking-wider mb-4">Học viên đã kích hoạt ({students.length})</h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {students.map((student) => (
                          <div key={student.id} className="flex items-center justify-between p-3 bg-slate-50 border border-slate-100 rounded-lg">
                            <span className="text-sm font-medium">{student.email}</span>
                            <button 
                              onClick={() => handleDeleteStudent(student.id)}
                              className="text-slate-300 hover:text-red-500 transition-colors"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : !isAuthorized ? (
                <div className="bg-white border border-red-100 rounded-3xl p-10 shadow-sm text-center">
                  <div className="w-20 h-20 bg-red-50 text-red-500 rounded-full flex items-center justify-center mx-auto mb-6">
                    <Settings size={40} />
                  </div>
                  <h2 className="text-2xl font-bold text-slate-800 mb-4">Bạn chưa có quyền truy cập</h2>
                  <p className="text-slate-500 mb-8 max-w-md mx-auto">
                    Email <strong>{user?.email}</strong> của bạn chưa được kích hoạt trong hệ thống bài giảng trả phí. 
                    Vui lòng liên hệ giảng viên để được cấp quyền.
                  </p>
                  <button className="px-8 py-3 bg-blue-600 text-white rounded-xl font-bold shadow-lg hover:bg-blue-700 transition-all">
                    Liên hệ hỗ trợ
                  </button>
                </div>
              ) : (
                <>
                  {/* Video Player Section */}
                  <div className="bg-black rounded-3xl overflow-hidden shadow-2xl aspect-video relative group border-4 border-white">
                    {activeLesson ? (
                      <ReactPlayer 
                        url={activeLesson.youtubeUrl}
                        width="100%"
                        height="100%"
                        controls
                        playing
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center text-white/50 flex-col gap-4">
                        <Video size={64} />
                        <p className="text-lg">Chọn một bài học để bắt đầu</p>
                      </div>
                    )}
                  </div>
                  
                  {/* Lesson Details */}
                  {activeLesson && (
                    <div className="bg-white border border-[#E2E8F0] rounded-3xl p-8 shadow-sm">
                      <div className="flex items-center gap-2 text-blue-600 font-bold text-sm uppercase tracking-widest mb-2">
                        <Play size={14} />
                        Bài {activeLesson.order}
                      </div>
                      <h2 className="font-display text-4xl font-black mb-4 leading-tight text-slate-900">
                        {activeLesson.title}
                      </h2>
                      <div className="h-1.5 w-24 bg-blue-600 rounded-full mb-8"></div>
                      <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100">
                        <h4 className="font-bold text-slate-400 uppercase text-xs tracking-wider mb-3">Nội dung bài học</h4>
                        <p className="text-[#64748B] text-lg leading-relaxed whitespace-pre-wrap">
                          {activeLesson.description || "Không có mô tả cho bài học này."}
                        </p>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Sidebar Lesson List (Student View) */}
            {!isAdminMode && (
              <div className="lg:col-span-4 space-y-4">
                <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-sm sticky top-24">
                  <div className="p-5 border-b border-[#E2E8F0] bg-gray-50 flex justify-between items-center">
                    <h3 className="font-bold flex items-center gap-2">
                      <Layout size={18} className="text-blue-600" />
                      Nội dung khoá học
                    </h3>
                    <span className="bg-blue-100 text-blue-700 text-[10px] uppercase font-bold py-1 px-2 rounded-full">
                      {lessons.length} Bài giảng
                    </span>
                  </div>
                  <div className="max-h-[calc(100vh-350px)] overflow-y-auto custom-scrollbar">
                    {lessons.length === 0 ? (
                      <div className="p-10 text-center text-slate-400">
                        <Video size={32} className="mx-auto mb-2 opacity-20" />
                        <p className="text-sm">Chưa có bài học nào được đăng.</p>
                      </div>
                    ) : (
                      lessons.map((lesson) => (
                        <button
                          key={lesson.id}
                          onClick={() => setActiveLesson(lesson)}
                          className={cn(
                            "w-full flex items-center gap-4 p-5 text-left border-b border-[#F1F5F9] transition-all hover:bg-gray-50 group",
                            activeLesson?.id === lesson.id ? "bg-blue-50 border-l-4 border-l-blue-600" : ""
                          )}
                        >
                          <div className={cn(
                            "w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 transition-all font-bold",
                            activeLesson?.id === lesson.id ? "bg-blue-600 text-white" : "bg-gray-100 text-[#64748B] group-hover:bg-blue-100"
                          )}>
                            {activeLesson?.id === lesson.id ? <Play size={18} /> : <span>{lesson.order}</span>}
                          </div>
                          <div className="flex-grow">
                            <p className={cn(
                              "font-bold text-[15px] leading-tight mb-1",
                              activeLesson?.id === lesson.id ? "text-blue-700" : "text-[#1E293B]"
                            )}>
                              {lesson.title}
                            </p>
                            <div className="flex items-center gap-3 text-xs text-gray-400">
                              <span className="flex items-center gap-1"><Video size={10} /> Video bài giảng</span>
                            </div>
                          </div>
                          <ChevronRight size={16} className={cn(
                            "text-gray-300 transition-transform",
                            activeLesson?.id === lesson.id ? "translate-x-1 text-blue-400" : ""
                          )} />
                        </button>
                      ))
                    )}
                  </div>
                  
                  {/* Progress Box */}
                  <div className="p-6 bg-slate-50 border-t border-slate-200">
                    <div className="bg-gradient-to-br from-blue-600 to-indigo-700 p-6 rounded-2xl text-white shadow-xl shadow-blue-100">
                      <h4 className="font-bold text-lg mb-2">Cần hỗ trợ?</h4>
                      <p className="text-blue-100 text-sm mb-4">Mọi thắc mắc về kỹ thuật chạy quảng cáo hãy liên hệ trực tiếp với giảng viên.</p>
                      <a 
                        href={zaloNumber ? `https://zalo.me/${zaloNumber}` : "#"} 
                        target="_blank" 
                        rel="noreferrer"
                        className="w-full bg-white text-blue-600 py-3 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-blue-50 transition-all uppercase text-sm tracking-wide no-underline"
                      >
                        Liên hệ Zalo: {zaloNumber || "Đang cập nhật"}
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="mt-12 border-t border-[#E2E8F0] py-10 px-6 text-center text-gray-400 text-sm bg-white">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
          <p>© 2024 FB Ads Academy. Bản quyền thuộc về giảng viên.</p>
          <div className="flex gap-6">
            <a href="#" className="hover:text-blue-600 transition-colors">Điều khoản</a>
            <a href="#" className="hover:text-blue-600 transition-colors">Chính sách bảo mật</a>
            <a href="#" className="hover:text-blue-600 transition-colors">Trợ giúp</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
