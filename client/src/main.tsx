import { StrictMode, useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api, CartProvider, STORE_NAME, useCart } from "./lib";
import Home from "./pages/Home";
import Shop from "./pages/Shop";
import ProductPage from "./pages/ProductPage";
import Brand from "./pages/Brand";
import { Cart, Success } from "./pages/Cart";
import { AdminLogin, AdminDashboard } from "./pages/Admin";
import { AddedModal } from "./components/Modal";
import CartDrawer from "./components/CartDrawer";
import LiquidGlass from "./components/LiquidGlass";
import Appearance, { useAppearanceInit } from "./components/Appearance";
import "./styles.css";
import "./glass-mobile.css";
import "./glass-all.css";
import "./glass-theme.css";

const STYLES = ["Crystal Clear", "Anti-Yellow Shield", "MagSafe Clear", "Shockproof Armor"];
const BagIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 7h12l1 13H5L6 7z" /><path d="M9 7a3 3 0 0 1 6 0" /></svg>
);

function useBrands() {
  const [brands, setBrands] = useState<{ brand: string }[]>([]);
  useEffect(() => { api("/brands").then(setBrands).catch(() => {}); }, []);
  return brands;
}

function Header() {
  const { count, setDrawer } = useCart();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [look, setLook] = useState(false);
  const brands = useBrands();
  const search = (e: FormEvent) => { e.preventDefault(); nav(`/shop?q=${encodeURIComponent(q)}`); };
  return (
    <>
      <div className="announce">Free shipping over ₹999 · Anti-yellowing guarantee</div>
      <header className="site-header">
        <div className="top">
          <Link to="/" className="logo" aria-label={`${STORE_NAME} home`}><span>ezy</span><small>liquid object</small></Link>
          <form className="search" onSubmit={search} role="search">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your phone model…" aria-label="Search" />
          </form>
          <div className="actions">
          <button className="icon-btn" aria-label="Appearance" onClick={() => setLook(true)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 3v18" fill="currentColor" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" /></svg>
          </button>
          <button className="icon-btn bag" aria-label={`Bag, ${count} items`} onClick={() => setDrawer(true)}>
            <BagIcon />{count > 0 && <b>{count}</b>}
          </button>
          </div>
        </div>
        <nav className="cats" aria-label="Categories">
          <Link to="/shop">All</Link>
          {brands.map((b) => <Link key={b.brand} to={`/brand/${encodeURIComponent(b.brand)}`}>{b.brand}</Link>)}
          {STYLES.map((s) => <Link key={s} to={`/shop?style=${encodeURIComponent(s)}`}>{s}</Link>)}
        </nav>
      </header>
      {look && <Appearance onClose={() => setLook(false)} />}
    </>
  );
}

/** Floating glass tab bar for phones (like iOS 26). Hidden on desktop via CSS. */
function TabBar() {
  const { count, setDrawer } = useCart();
  return (
    <nav className="tabbar glass" aria-label="Main">
      <NavLink to="/" end>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>
        <span>Home</span>
      </NavLink>
      <NavLink to="/shop">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="7" y="2" width="10" height="20" rx="3" /><path d="M11 18h2" /></svg>
        <span>Cases</span>
      </NavLink>
      <button onClick={() => setDrawer(true)}>
        <span className="tb-bag"><BagIcon />{count > 0 && <b>{count}</b>}</span>
        <span>Bag</span>
      </button>
    </nav>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="news">
        <div><h3>Join the clear club</h3><p>New model cases the day phones launch, plus 10% off your first order.</p></div>
        <form onSubmit={(e) => { e.preventDefault(); alert("Thanks for subscribing!"); }}>
          <input type="email" required placeholder="Your email" /><button className="btn">Subscribe</button>
        </form>
      </div>
      <div className="cols">
        <div><h4>{STORE_NAME}</h4><p>Transparent phone cases only. Made to show your phone, not hide it.</p></div>
        <div><h4>Shop</h4><Link to="/shop">All cases</Link><Link to="/brand/Apple">iPhone cases</Link><Link to="/brand/Samsung">Samsung cases</Link><Link to="/brand/Xiaomi">Xiaomi cases</Link></div>
        <div><h4>Help</h4><span>Shipping &amp; returns</span><span>Warranty</span><span>Contact us</span></div>
      </div>
      <p className="copy">© {new Date().getFullYear()} {STORE_NAME}</p>
    </footer>
  );
}

function Layout() {
  useAppearanceInit();
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  if (pathname.startsWith("/admin")) {
    return (
      <Routes>
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin" element={<AdminDashboard />} />
      </Routes>
    );
  }
  return (
    <>
      <Header />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/brand/:brand" element={<Brand />} />
          <Route path="/product/:slug" element={<ProductPage />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/order/success" element={<Success />} />
          <Route path="*" element={<p className="wrap">Page not found.</p>} />
        </Routes>
      </main>
      <Footer />
      <TabBar />
      <CartDrawer />
      <AddedModal />
      <LiquidGlass />
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <CartProvider>
        <Layout />
      </CartProvider>
    </BrowserRouter>
  </StrictMode>
);
