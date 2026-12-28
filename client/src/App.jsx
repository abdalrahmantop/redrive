import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth.jsx';
import { AdminLayout, CompanyLayout, PublicLayout, RequireAuth } from './components/Layout.jsx';
import { Loading } from './components/ui.jsx';
import Home from './pages/Home.jsx';

// Each page is downloaded the first time it is opened, so the first visit loads less (Home stays in the main file).
const Search = lazy(() => import('./pages/Search.jsx'));
const CarDetails = lazy(() => import('./pages/CarDetails.jsx'));
const Checkout = lazy(() => import('./pages/Checkout.jsx'));
const Login = lazy(() => import('./pages/Login.jsx'));
const Register = lazy(() => import('./pages/Register.jsx'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword.jsx'));
const SetPassword = lazy(() => import('./pages/SetPassword.jsx'));
const Reports = lazy(() => import('./pages/Reports.jsx'));
const MyRentals = lazy(() => import('./pages/MyRentals.jsx'));
const RentalDetails = lazy(() => import('./pages/RentalDetails.jsx'));
const Favorites = lazy(() => import('./pages/Favorites.jsx'));
const Notifications = lazy(() => import('./pages/Notifications.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const Assistant = lazy(() => import('./pages/Assistant.jsx'));
const Terms = lazy(() => import('./pages/Terms.jsx'));
const CompanyProfile = lazy(() => import('./pages/CompanyProfile.jsx'));
const CoDashboard = lazy(() => import('./pages/company/Dashboard.jsx'));
const CoCars = lazy(() => import('./pages/company/Cars.jsx'));
const CoCarForm = lazy(() => import('./pages/company/CarForm.jsx'));
const CoRequests = lazy(() => import('./pages/company/Requests.jsx'));
const CoRentals = lazy(() => import('./pages/company/Rentals.jsx'));
const CoRentalDetail = lazy(() => import('./pages/company/RentalDetail.jsx'));
const CoFinance = lazy(() => import('./pages/company/Finance.jsx'));
const CoRenterProfile = lazy(() => import('./pages/company/RenterProfile.jsx'));
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard.jsx'));
const AdminVerify = lazy(() => import('./pages/admin/Verify.jsx'));
const AdminCars = lazy(() => import('./pages/admin/Cars.jsx'));
const AdminUsers = lazy(() => import('./pages/admin/Users.jsx'));
const AdminSettlements = lazy(() => import('./pages/admin/Settlements.jsx'));
const AdminReports = lazy(() => import('./pages/admin/Reports.jsx'));

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<main className="container page-body"><Loading lines={5} /></main>}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/set-password" element={<SetPassword />} />
          <Route element={<PublicLayout />}>
            <Route index element={<Home />} />
            <Route path="search" element={<Search />} />
            <Route path="cars/:id" element={<CarDetails />} />
            <Route path="companies/:id" element={<CompanyProfile />} />
            <Route path="assistant" element={<Assistant />} />
            <Route path="terms" element={<Terms />} />
            <Route path="checkout/:carId" element={<RequireAuth roles={['renter']}><Checkout /></RequireAuth>} />
            <Route path="rentals" element={<RequireAuth roles={['renter']}><MyRentals /></RequireAuth>} />
            <Route path="rentals/:id" element={<RequireAuth roles={['renter']}><RentalDetails /></RequireAuth>} />
            <Route path="favorites" element={<RequireAuth roles={['renter']}><Favorites /></RequireAuth>} />
            <Route path="notifications" element={<RequireAuth><Notifications /></RequireAuth>} />
            <Route path="profile" element={<RequireAuth><Profile /></RequireAuth>} />
            <Route path="reports" element={<RequireAuth roles={['renter']}><Reports /></RequireAuth>} />
          </Route>
          <Route path="company" element={<RequireAuth roles={['company']}><CompanyLayout /></RequireAuth>}>
            <Route index element={<CoDashboard />} />
            <Route path="cars" element={<CoCars />} />
            <Route path="cars/new" element={<CoCarForm />} />
            <Route path="cars/:id" element={<CoCarForm />} />
            <Route path="requests" element={<CoRequests />} />
            <Route path="rentals" element={<CoRentals />} />
            <Route path="rentals/:id" element={<CoRentalDetail />} />
            <Route path="finance" element={<CoFinance />} />
            <Route path="renters/:id" element={<CoRenterProfile />} />
            <Route path="settings" element={<Profile />} />
            <Route path="reports" element={<Reports />} />
          </Route>
          <Route path="admin" element={<RequireAuth roles={['admin']}><AdminLayout /></RequireAuth>}>
            <Route index element={<AdminDashboard />} />
            <Route path="verify" element={<AdminVerify />} />
            <Route path="cars" element={<AdminCars />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="settlements" element={<AdminSettlements />} />
            <Route path="reports" element={<AdminReports />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}
