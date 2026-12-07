import React, { useEffect, useMemo, useState } from 'react';
import {
  ShoppingCart, Car, CheckCircle2, Lock, Plus, Minus, Search,
  Store, PackagePlus, Star, ShieldCheck, Truck, Tag, ChevronLeft, X, Layers
} from 'lucide-react';
import { apiFetch, enqueueOfflineMutation } from '../lib/api';
import { useOnlineStatus } from '../hooks/usePWA';
import { User } from '../types';

interface Props {
  user: User | null;
  mode: 'market' | 'transport';
  onOpenAuth: () => void;
}

interface CartItem {
  product_id: number;
  store_id: number;
  store_name: string;
  name: string;
  unit_price: number;
  qty: number;
}

interface ProductViewItem {
  id: number;
  store_id: number;
  store_name: string;
  store_category: string;
  store_address: string;
  store_rating: number;
  prep_time_min: number;
  name: string;
  category: string;
  description: string;
  price: number;
  discount_price: number | null;
  effective_price: number;
  stock: number;
  unit: string;
  image_url: string | null;
}

const MARKET_DEPARTMENTS: Array<{ id: string; label: string; shortLabel: string }> = [
  { id: 'all', label: 'جميع الأقسام', shortLabel: 'الكل' },
  { id: 'سوبرماركت وخضار', label: 'السوبرماركت والبقالة والخضار', shortLabel: 'السوبرماركت' },
  { id: 'مطاعم وطعام', label: 'المطاعم والمأكولات', shortLabel: 'مطاعم وطعام' },
  { id: 'صيدليات', label: 'الصيدليات والعناية', shortLabel: 'صيدليات' },
  { id: 'أجهزة ومنزل', label: 'الأجهزة المنزلية والإلكترونيات', shortLabel: 'أجهزة وإلكترونيات' },
  { id: 'ملابس وأحذية', label: 'الأزياء والمفروشات', shortLabel: 'ملابس ومفروشات' },
  { id: 'مستلزمات زراعية وعدد', label: 'العدد ومستلزمات الزراعة', shortLabel: 'عدد وزراعة' },
];

export const MarketTransportModule: React.FC<Props> = ({ user, mode, onOpenAuth }) => {
  const [stores, setStores] = useState<Array<Record<string, unknown>>>([]);
  const [department, setDepartment] = useState('all');
  const [subCategorySearch, setSubCategorySearch] = useState('');
  const [dealsOnly, setDealsOnly] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc' | 'rating'>('featured');
  const [searchQuery, setSearchQuery] = useState('');

  // Seller Onboarding & Product Management Panel
  const [sellerOpen, setSellerOpen] = useState(false);
  const [newStoreName, setNewStoreName] = useState('');
  const [newStoreCat, setNewStoreCat] = useState('سوبرماركت وخضار');
  const [newStoreAddr, setNewStoreAddr] = useState('برهمتوش — الشارع الرئيسي');
  const [newStorePrep, setNewStorePrep] = useState('20');
  const [newStoreDesc, setNewStoreDesc] = useState('');
  const [newStoreDelivery, setNewStoreDelivery] = useState(true);
  const [newStorePickup, setNewStorePickup] = useState(true);

  const [prodStoreId, setProdStoreId] = useState<number>(0);
  const [prodName, setProdName] = useState('');
  const [prodCat, setProdCat] = useState('بقالة');
  const [prodPrice, setProdPrice] = useState('');
  const [prodDiscount, setProdDiscount] = useState('');
  const [prodStock, setProdStock] = useState('25');
  const [prodUnit, setProdUnit] = useState('قطعة');
  const [prodDesc, setProdDesc] = useState('');

  // Quick Product Detail Modal
  const [selectedProduct, setSelectedProduct] = useState<ProductViewItem | null>(null);

  // Cart & Checkout
  const [cart, setCart] = useState<CartItem[]>([]);
  const [fulfillmentType, setFulfillmentType] = useState<'delivery' | 'pickup'>('delivery');
  const [deliveryAddress, setDeliveryAddress] = useState('برهمتوش — الشارع الرئيسي');

  // Transport (Driver-Determined Pricing)
  const [trips, setTrips] = useState<Array<Record<string, unknown>>>([]);
  const [vehicleFilter, setVehicleFilter] = useState('all');
  const [tripSearch, setTripSearch] = useState('');
  const [vehicleType, setVehicleType] = useState('tuktuk');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [tripNotes, setTripNotes] = useState('');
  const [bidAmountMap, setBidAmountMap] = useState<Record<number, string>>({});

  const [notice, setNotice] = useState<string | null>(null);
  const isOnline = useOnlineStatus();

  const loadAll = () => {
    if (mode === 'market') {
      apiFetch<{ stores: Array<Record<string, unknown>> }>('/api/stores', {}, true)
        .then((d) => {
          const list = d.stores || [];
          setStores(list);
          if (user && prodStoreId === 0) {
            const mine = list.find((s) => Number(s.owner_user_id) === user.id);
            if (mine) setProdStoreId(Number(mine.id));
          }
        })
        .catch(() => {});
    } else {
      apiFetch<{ requests: Array<Record<string, unknown>> }>('/api/transport/requests', {}, true)
        .then((d) => setTrips(d.requests || []))
        .catch(() => {});
    }
  };

  useEffect(() => {
    loadAll();
  }, [mode, user?.id]);

  const myStores = useMemo(
    () => (user ? stores.filter((s) => Number(s.owner_user_id) === user.id || user.role === 'admin') : []),
    [stores, user]
  );

  const allProducts: ProductViewItem[] = useMemo(
    () =>
      stores.flatMap((s) =>
        ((s.products as Array<Record<string, unknown>>) || []).map((p) => ({
          id: Number(p.id),
          store_id: Number(s.id),
          store_name: String(s.name || ''),
          store_category: String(s.category || ''),
          store_address: String(s.address || 'برهمتوش'),
          store_rating: Number(s.rating_avg || 4.8),
          prep_time_min: Number(s.prep_time_min || 20),
          name: String(p.name || ''),
          category: String(p.category || 'عام'),
          description: String(p.description || ''),
          price: Number(p.price || 0),
          discount_price: p.discount_price !== null && p.discount_price !== undefined ? Number(p.discount_price) : null,
          effective_price: Number(p.discount_price ?? p.price ?? 0),
          stock: Number(p.stock || 0),
          unit: String(p.unit || 'قطعة'),
          image_url: p.image_url ? String(p.image_url) : (s.cover_url ? String(s.cover_url) : null),
        }))
      ),
    [stores]
  );

  const discountedProducts = useMemo(
    () => allProducts.filter((p) => p.discount_price !== null && p.discount_price < p.price),
    [allProducts]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sub = subCategorySearch.trim().toLowerCase();
    const list = allProducts.filter((p) => {
      if (department !== 'all' && p.store_category !== department) return false;
      if (dealsOnly && !(p.discount_price !== null && p.discount_price < p.price)) return false;
      if (inStockOnly && p.stock <= 0) return false;
      if (sub && !`${p.category} ${p.name} ${p.description}`.toLowerCase().includes(sub)) return false;
      if (q && !`${p.name} ${p.category} ${p.store_name} ${p.store_category} ${p.description}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.effective_price - b.effective_price);
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.effective_price - a.effective_price);
    if (sortBy === 'rating') return [...list].sort((a, b) => b.store_rating - a.store_rating);
    return list;
  }, [allProducts, department, dealsOnly, inStockOnly, subCategorySearch, searchQuery, sortBy]);

  const addToCart = (prod: ProductViewItem) => {
    if (cart.length > 0 && cart[0].store_id !== prod.store_id) {
      setNotice(`لضمان دقة الفاتورة، يجب أن تكون منتجات السلة من متجر واحد (${cart[0].store_name}).`);
      return;
    }
    const existing = cart.find((c) => c.product_id === prod.id);
    if (existing) {
      setCart(cart.map((c) => (c.product_id === existing.product_id ? { ...c, qty: c.qty + 1 } : c)));
    } else {
      setCart([
        ...cart,
        {
          product_id: prod.id,
          store_id: prod.store_id,
          store_name: prod.store_name,
          name: prod.name,
          unit_price: prod.effective_price,
          qty: 1,
        },
      ]);
    }
    setNotice(`تمت إضافة "${prod.name}" إلى سلة المشتريات.`);
  };

  const checkout = async () => {
    if (!user) return onOpenAuth();
    if (cart.length === 0) return;
    const idempotencyKey = `ord_${user.id}_${Date.now()}`;
    const payload = {
      store_id: cart[0].store_id,
      items: cart.map((c) => ({ product_id: c.product_id, qty: c.qty })),
      fulfillment_type: fulfillmentType,
      delivery_address: deliveryAddress,
      idempotency_key: idempotencyKey,
    };

    if (!isOnline) {
      enqueueOfflineMutation({
        id: idempotencyKey,
        url: '/api/orders',
        method: 'POST',
        body: payload,
        createdAt: new Date().toISOString(),
        label: `طلب من ${cart[0].store_name}`,
      });
      setCart([]);
      setNotice('تم حفظ الطلب محليًا بمفتاح عدم التكرار وسيُرسل تلقائيًا عند عودة الاتصال.');
      return;
    }

    try {
      const res = await apiFetch<{ order: { order_code: string; total: number } }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setCart([]);
      setNotice(`تم تأكيد الطلب والفاتورة بنجاح (${res.order.order_code}) — الإجمالي ${res.order.total} ج.م`);
      loadAll();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'تعذر إتمام الطلب');
    }
  };

  const filteredTrips = trips.filter((t) => {
    if (vehicleFilter !== 'all' && String(t.vehicle_type) !== vehicleFilter) return false;
    if (tripSearch.trim()) {
      const hay = `${t.request_code} ${t.origin} ${t.destination} ${t.notes}`.toLowerCase();
      if (!hay.includes(tripSearch.trim().toLowerCase())) return false;
    }
    return true;
  });

  const cartQtyTotal = cart.reduce((a, b) => a + b.qty, 0);
  const cartSubtotal = cart.reduce((sum, i) => sum + i.unit_price * i.qty, 0);

  return (
    <div className="space-y-5">
      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button onClick={() => setNotice(null)} className="text-slate-500 hover:text-slate-800">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {mode === 'market' && (
        <div className="space-y-5">
          {/* 1. Amazon-Style Dark Navy Marketplace Search & Department Bar */}
          <section className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0F172A] text-white shadow-sm">
            <div className="flex flex-wrap items-center gap-3 p-4">
              <div className="flex items-center gap-2.5 shrink-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-slate-950">
                  <Store className="h-5 w-5" />
                </div>
                <div>
                  <div className="font-display text-sm font-extrabold">متاجر وسوبرماركت برهمتوش</div>
                  <div className="text-[11px] text-amber-300">تسوق بالأقسام · توصيل للباب خلال دقائق</div>
                </div>
              </div>

              {/* Integrated Department + Search Combo Bar */}
              <div className="flex min-w-[260px] flex-1 overflow-hidden rounded-xl border border-slate-700 bg-white text-slate-900">
                <select
                  aria-label="اختيار قسم المتجر"
                  value={department}
                  onChange={(e) => {
                    setDepartment(e.target.value);
                    setSubCategorySearch('');
                  }}
                  className="border-l border-slate-200 bg-slate-100 px-3 py-2.5 text-xs font-semibold text-slate-800 focus:outline-none"
                >
                  {MARKET_DEPARTMENTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.shortLabel}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث عن أرز، زيت، خضار، غلاية، دواء، متجر..."
                  className="w-full px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSubCategorySearch('')}
                  aria-label="بحث في السوق"
                  className="flex items-center justify-center bg-amber-400 px-4 text-slate-950 transition hover:bg-amber-500"
                >
                  <Search className="h-4 w-4" />
                </button>
              </div>

              {/* Seller Portal & Cart Counter */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!user) return onOpenAuth();
                    setSellerOpen(!sellerOpen);
                  }}
                  className={`flex h-10 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition whitespace-nowrap ${
                    sellerOpen
                      ? 'border-amber-400 bg-amber-400 text-slate-950'
                      : 'border-slate-700 bg-slate-800/80 text-white hover:border-amber-400'
                  }`}
                >
                  <PackagePlus className="h-4 w-4" />
                  <span>{sellerOpen ? 'إغلاق لوحة البائع' : 'سجّل متجرك / أضف منتجاتك'}</span>
                </button>

                <div className="flex h-10 items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs">
                  <ShoppingCart className="h-4 w-4 text-amber-400" />
                  <span className="font-mono font-bold tabular-nums">{cartQtyTotal}</span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono font-bold text-amber-300 tabular-nums">{cartSubtotal} ج.م</span>
                </div>
              </div>
            </div>

            {/* Secondary Horizontal Department Ribbon */}
            <div className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-800 bg-[#162032] px-4 py-2">
              {MARKET_DEPARTMENTS.map((dep) => (
                <button
                  key={dep.id}
                  onClick={() => {
                    setDepartment(dep.id);
                    setDealsOnly(false);
                    setSubCategorySearch('');
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                    department === dep.id && !dealsOnly
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {dep.shortLabel}
                </button>
              ))}
              <button
                onClick={() => setDealsOnly(!dealsOnly)}
                className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                  dealsOnly ? 'bg-rose-600 text-white' : 'text-amber-300 hover:bg-slate-800'
                }`}
              >
                <Tag className="h-3.5 w-3.5" />
                عروض وتخفيضات اليوم
              </button>
            </div>
          </section>

          {/* 2. Seller Registration & Product Management Panel (when toggled open) */}
          {sellerOpen && (
            <section className="grid gap-5 rounded-2xl border border-amber-300 bg-white p-5 shadow-sm lg:grid-cols-2 dark:border-amber-800/60 dark:bg-slate-900">
              {/* Register New Store */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!user) return onOpenAuth();
                  try {
                    const res = await apiFetch<{ id: number }>('/api/stores', {
                      method: 'POST',
                      body: JSON.stringify({
                        name: newStoreName,
                        category: newStoreCat,
                        address: newStoreAddr,
                        prep_time_min: Number(newStorePrep || 20),
                        description: newStoreDesc,
                        delivery_available: newStoreDelivery,
                        pickup_available: newStorePickup,
                      }),
                    });
                    setProdStoreId(res.id);
                    setNewStoreName('');
                    setNewStoreDesc('');
                    setNotice('تم تسجيل المتجر وفتحه في سوق برهمتوش! يمكنك الآن إضافة المنتجات إليه.');
                    loadAll();
                  } catch (err: unknown) {
                    setNotice(err instanceof Error ? err.message : 'تعذر تسجيل المتجر');
                  }
                }}
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950"
              >
                <h2 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                  <Store className="h-4 w-4 text-amber-600" />
                  خانات تسجيل متجر أو سوبرماركت جديد
                </h2>
                <input
                  type="text"
                  required
                  value={newStoreName}
                  onChange={(e) => setNewStoreName(e.target.value)}
                  placeholder="الاسم التجاري للمتجر أو السوبرماركت"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={newStoreCat}
                    onChange={(e) => setNewStoreCat(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    {MARKET_DEPARTMENTS.filter((d) => d.id !== 'all').map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.shortLabel}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={5}
                    value={newStorePrep}
                    onChange={(e) => setNewStorePrep(e.target.value)}
                    placeholder="زمن التجهيز (دقيقة)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <input
                  type="text"
                  required
                  value={newStoreAddr}
                  onChange={(e) => setNewStoreAddr(e.target.value)}
                  placeholder="العنوان في برهمتوش"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <input
                  type="text"
                  value={newStoreDesc}
                  onChange={(e) => setNewStoreDesc(e.target.value)}
                  placeholder="وصف موجز للأصناف والخدمات"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <div className="flex gap-4 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={newStoreDelivery} onChange={(e) => setNewStoreDelivery(e.target.checked)} />
                    توصيل للمنازل
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={newStorePickup} onChange={(e) => setNewStorePickup(e.target.checked)} />
                    استلام من المتجر
                  </label>
                </div>
                <button type="submit" className="w-full rounded-lg bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950">
                  فتح المتجر ونشره في السوق
                </button>
              </form>

              {/* Add Product to Owned Store */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!user) return onOpenAuth();
                  const targetStore = prodStoreId || Number(myStores[0]?.id || 0);
                  if (!targetStore) {
                    setNotice('أنشئ متجرًا أولًا في الخانة المجاورة لإضافة المنتجات إليه.');
                    return;
                  }
                  try {
                    await apiFetch(`/api/stores/${targetStore}/products`, {
                      method: 'POST',
                      body: JSON.stringify({
                        name: prodName,
                        category: prodCat,
                        price: Number(prodPrice),
                        discount_price: prodDiscount ? Number(prodDiscount) : null,
                        stock: Number(prodStock || 10),
                        unit: prodUnit,
                        description: prodDesc,
                      }),
                    });
                    setProdName('');
                    setProdPrice('');
                    setProdDiscount('');
                    setProdDesc('');
                    setNotice('تمت إضافة المنتج وعرضه مباشرة في أقسام السوق.');
                    loadAll();
                  } catch (err: unknown) {
                    setNotice(err instanceof Error ? err.message : 'تعذر إضافة المنتج');
                  }
                }}
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950"
              >
                <h2 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                  <PackagePlus className="h-4 w-4 text-teal-600" />
                  إضافة منتج جديد لمتجرك ({myStores.length} متجر متاح)
                </h2>
                <select
                  value={prodStoreId || Number(myStores[0]?.id || 0)}
                  onChange={(e) => setProdStoreId(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  {myStores.length === 0 ? (
                    <option value={0}>لا توجد متاجر مسجلة باسمك بعد — أنشئ متجرًا أولًا</option>
                  ) : (
                    myStores.map((ms) => (
                      <option key={Number(ms.id)} value={Number(ms.id)}>
                        {String(ms.name)} ({String(ms.category)})
                      </option>
                    ))
                  )}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="اسم المنتج"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    value={prodCat}
                    onChange={(e) => setProdCat(e.target.value)}
                    placeholder="القسم الفرعي (بقالة، ألبان...)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <input
                    type="number"
                    required
                    min={1}
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    placeholder="السعر"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="number"
                    min={1}
                    value={prodDiscount}
                    onChange={(e) => setProdDiscount(e.target.value)}
                    placeholder="سعر الخصم"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="number"
                    min={1}
                    value={prodStock}
                    onChange={(e) => setProdStock(e.target.value)}
                    placeholder="المخزون"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    value={prodUnit}
                    onChange={(e) => setProdUnit(e.target.value)}
                    placeholder="الوحدة"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <input
                  type="text"
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  placeholder="مواصفات المنتج أو العبوة..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <button type="submit" className="w-full rounded-lg bg-teal-700 py-2.5 text-xs font-bold text-white hover:bg-teal-600">
                  إضافة المنتج للمتجر
                </button>
              </form>
            </section>
          )}

          {/* 3. Amazon-Style 4-Quadrant Showcase Grid (Always clean & structured) */}
          {department === 'all' && !searchQuery.trim() && !dealsOnly && !subCategorySearch && (
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {/* Card 1: Supermarket & Fresh Groceries (4 Tiles) */}
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                    السوبرماركت والبقالة الطازجة
                  </h2>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {[
                      { label: 'بقالة وأرز وزيوت', q: 'بقالة' },
                      { label: 'خضار وفاكهة', q: 'خضار' },
                      { label: 'مخبوزات بلدية', q: 'مخبوزات' },
                      { label: 'ألبان وأجبان', q: 'ألبان' },
                    ].map((tile) => (
                      <button
                        key={tile.label}
                        onClick={() => {
                          setDepartment('سوبرماركت وخضار');
                          setSubCategorySearch(tile.q);
                        }}
                        className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-start transition hover:border-amber-400 hover:bg-amber-50/40 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200">{tile.label}</div>
                        <div className="mt-1 text-[10px] text-teal-700 dark:text-teal-400">تسوق الآن</div>
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  onClick={() => setDepartment('سوبرماركت وخضار')}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline dark:text-teal-400"
                >
                  تصفح السوبرماركت كاملًا <ChevronLeft className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Card 2: Daily Village Deals (4 Discounted Items) */}
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                    عروض وتخفيضات برهمتوش
                  </h2>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {discountedProducts.slice(0, 4).map((dp) => {
                      const pct = Math.round(((dp.price - dp.effective_price) / dp.price) * 100);
                      return (
                        <button
                          key={dp.id}
                          onClick={() => setSelectedProduct(dp)}
                          className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-start transition hover:border-rose-400 dark:border-slate-800 dark:bg-slate-950"
                        >
                          <div className="font-mono text-[10px] font-extrabold text-rose-600 tabular-nums">خصم {pct}%</div>
                          <div className="mt-0.5 line-clamp-1 text-[11px] font-bold text-slate-900 dark:text-white">{dp.name}</div>
                          <div className="mt-1 font-mono text-[11px] font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                            {dp.effective_price} ج.م
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <button
                  onClick={() => setDealsOnly(true)}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:underline"
                >
                  عرض جميع التخفيضات <ChevronLeft className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Card 3: Home Appliances, Electronics & Fashion */}
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                    الأجهزة المنزلية والأزياء والعدد
                  </h2>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {[
                      { label: 'أجهزة وإلكترونيات', dep: 'أجهزة ومنزل' },
                      { label: 'ملابس ومفروشات', dep: 'ملابس وأحذية' },
                      { label: 'عدد ومستلزمات ري', dep: 'مستلزمات زراعية وعدد' },
                      { label: 'صيدليات وعناية', dep: 'صيدليات' },
                    ].map((box) => (
                      <button
                        key={box.label}
                        onClick={() => setDepartment(box.dep)}
                        className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-start transition hover:border-amber-400 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200">{box.label}</div>
                        <div className="mt-1 text-[10px] text-amber-700 dark:text-amber-400">تصفح القسم</div>
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  onClick={() => setDepartment('أجهزة ومنزل')}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline dark:text-teal-400"
                >
                  استكشف الأجهزة والإلكترونيات <ChevronLeft className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Card 4: Merchant Registration & Storefront Box */}
              <div className="flex flex-col justify-between rounded-2xl border border-amber-300/80 bg-gradient-to-b from-amber-50/70 to-white p-4 dark:border-amber-800/50 dark:from-amber-950/20 dark:to-slate-900">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                    <Layers className="h-4 w-4" />
                    بوابة التجار والمتاجر
                  </div>
                  <h2 className="mt-1 font-display text-base font-extrabold text-slate-900 dark:text-white">
                    افتح متجرك في برهمتوش
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    سجل السوبرماركت أو المطعم أو محل الأجهزة والملابس وأضف منتجاتك والأسعار فورًا مع ربط آلي بالتوصيل والفواتير.
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-white p-2.5 dark:bg-slate-950">
                      <div className="text-[10px] text-slate-500">المتاجر النشطة</div>
                      <div className="font-mono text-base font-extrabold tabular-nums">{stores.length}</div>
                    </div>
                    <div className="rounded-lg bg-white p-2.5 dark:bg-slate-950">
                      <div className="text-[10px] text-slate-500">الأصناف المتوفرة</div>
                      <div className="font-mono text-base font-extrabold tabular-nums">{allProducts.length}</div>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!user) return onOpenAuth();
                    setSellerOpen(true);
                  }}
                  className="mt-4 w-full rounded-xl bg-amber-400 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-500"
                >
                  تسجيل متجر أو إضافة منتج
                </button>
              </div>
            </section>
          )}

          {/* 4. Main Amazon-Style Catalog Workspace (Filters Left + Products/Stores Center + Cart Right) */}
          <section className="grid gap-5 lg:grid-cols-12">
            {/* Faceted Filter Sidebar */}
            <aside className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-3 dark:border-slate-800 dark:bg-slate-900 h-fit">
              <div>
                <h3 className="font-display text-xs font-extrabold text-slate-900 dark:text-white">الأقسام الرئيسية</h3>
                <div className="mt-2 space-y-1">
                  {MARKET_DEPARTMENTS.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => {
                        setDepartment(d.id);
                        setSubCategorySearch('');
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition ${
                        department === d.id
                          ? 'bg-slate-900 font-bold text-white dark:bg-teal-700'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{d.shortLabel}</span>
                      <span className="font-mono text-[10px] opacity-75 tabular-nums">
                        {d.id === 'all' ? allProducts.length : allProducts.filter((p) => p.store_category === d.id).length}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                <h3 className="font-display font-extrabold text-slate-900 dark:text-white">خيارات التصفية والترتيب</h3>
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input type="checkbox" checked={dealsOnly} onChange={(e) => setDealsOnly(e.target.checked)} />
                  العروض والتخفيضات فقط
                </label>
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input type="checkbox" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} />
                  المتوفر بالمخزون فقط
                </label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="featured">ترتيب حسب: الموصى به</option>
                  <option value="price_asc">السعر: من الأقل إلى الأعلى</option>
                  <option value="price_desc">السعر: من الأعلى إلى الأقل</option>
                  <option value="rating">تقييم المتجر الأعلى</option>
                </select>
                {(department !== 'all' || dealsOnly || inStockOnly || searchQuery || subCategorySearch) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDepartment('all');
                      setDealsOnly(false);
                      setInStockOnly(false);
                      setSearchQuery('');
                      setSubCategorySearch('');
                    }}
                    className="w-full rounded-lg border border-slate-200 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    إعادة ضبط الفلاتر
                  </button>
                )}
              </div>

              {/* Stores Quick List */}
              <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                <h3 className="font-display text-xs font-extrabold text-slate-900 dark:text-white">المتاجر المسجلة</h3>
                <div className="mt-2 space-y-2 text-xs">
                  {stores
                    .filter((s) => department === 'all' || String(s.category) === department)
                    .map((s) => (
                      <button
                        key={Number(s.id)}
                        onClick={() => setSearchQuery(String(s.name))}
                        className="flex w-full items-center justify-between rounded-lg bg-slate-50 p-2 text-start transition hover:bg-slate-100 dark:bg-slate-950 dark:hover:bg-slate-800"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-bold text-slate-900 dark:text-white">{String(s.name)}</div>
                          <div className="truncate text-[10px] text-slate-500">{String(s.address)} · {Number(s.prep_time_min)} د</div>
                        </div>
                        <span className="font-mono text-[11px] font-bold text-amber-600 shrink-0 tabular-nums">
                          ★ {Number(s.rating_avg || 4.8).toFixed(1)}
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            </aside>

            {/* Product Grid (Amazon-Style Dense Structured Retail Cards) */}
            <div className="space-y-4 lg:col-span-6">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                  النتائج ({filteredProducts.length} منتج)
                  {subCategorySearch ? ` · ${subCategorySearch}` : ''}
                </span>
                <span className="text-[11px] text-slate-500">اضغط على أي منتج لعرض التفاصيل ومقارنة المتاجر</span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {filteredProducts.map((prod) => {
                  const hasDiscount = prod.discount_price !== null && prod.discount_price < prod.price;
                  const pct = hasDiscount ? Math.round(((prod.price - prod.effective_price) / prod.price) * 100) : 0;
                  return (
                    <article
                      key={prod.id}
                      className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div>
                        {/* Neutral Backdrop Media Slot */}
                        <button
                          type="button"
                          onClick={() => setSelectedProduct(prod)}
                          className="relative block h-40 w-full overflow-hidden bg-slate-100 text-start dark:bg-slate-950"
                        >
                          {prod.image_url ? (
                            <img
                              src={prod.image_url}
                              alt={prod.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition duration-300 hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-slate-400">
                              <Store className="h-8 w-8" />
                            </div>
                          )}
                        </button>

                        <div className="p-4">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span className="font-semibold text-teal-700 dark:text-teal-400">{prod.category}</span>
                            <span className="inline-flex items-center gap-0.5 font-mono font-bold text-amber-600 tabular-nums">
                              <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                              {prod.store_rating.toFixed(1)}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedProduct(prod)}
                            className="mt-1.5 line-clamp-2 text-start font-display text-sm font-bold leading-snug text-slate-900 hover:text-teal-700 dark:text-white dark:hover:text-amber-300"
                          >
                            {prod.name}
                          </button>

                          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                            <span className="truncate">{prod.store_name}</span>
                          </div>

                          {/* Amazon-style Price Block */}
                          <div className="mt-3 flex flex-wrap items-baseline gap-2">
                            <span className="font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                              {prod.effective_price} <span className="text-xs font-semibold">ج.م</span>
                            </span>
                            {hasDiscount && (
                              <>
                                <span className="font-mono text-xs text-slate-400 line-through tabular-nums">{prod.price} ج.م</span>
                                <span className="font-mono text-[11px] font-bold text-rose-600 tabular-nums">وفّر {pct}%</span>
                              </>
                            )}
                          </div>

                          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <Truck className="h-3 w-3 text-emerald-600" />
                              تجهيز {prod.prep_time_min} د
                            </span>
                            <span className="tabular-nums">
                              {prod.stock > 0 ? `متوفر (${prod.stock} ${prod.unit})` : 'نفد المخزون'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-slate-100 p-3 dark:border-slate-800">
                        <button
                          type="button"
                          disabled={prod.stock <= 0}
                          onClick={() => addToCart(prod)}
                          className="w-full rounded-xl bg-amber-400 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-500 disabled:opacity-40"
                        >
                          {prod.stock > 0 ? 'أضف إلى السلة' : 'غير متوفر حاليًا'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {filteredProducts.length === 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  لا توجد منتجات مطابقة لخيارات البحث الحالية. جرّب إعادة ضبط الفلاتر أو اختيار قسم آخر.
                </div>
              )}
            </div>

            {/* Sticky Cart & Checkout Panel */}
            <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5 lg:sticky lg:top-20 lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <h2 className="flex items-center gap-2 font-display text-sm font-extrabold">
                  <ShoppingCart className="h-4 w-4 text-amber-600" />
                  سلة المشتريات والفاتورة
                </h2>
                <span className="font-mono text-xs font-bold tabular-nums">{cartQtyTotal} صنف</span>
              </div>

              {cart.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  السلة فارغة حاليًا. اختر منتجات من السوبرماركت أو المتاجر لإضافتها.
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    المتجر: {cart[0].store_name}
                  </div>
                  {cart.map((item) => (
                    <div key={item.product_id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{item.name}</div>
                        <div className="font-mono text-slate-500 tabular-nums">{item.unit_price} ج.م</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() =>
                            setCart(
                              cart
                                .map((c) => (c.product_id === item.product_id ? { ...c, qty: c.qty - 1 } : c))
                                .filter((c) => c.qty > 0)
                            )
                          }
                          className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 dark:border-slate-700"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-5 text-center font-mono tabular-nums">{item.qty}</span>
                        <button
                          onClick={() =>
                            setCart(cart.map((c) => (c.product_id === item.product_id ? { ...c, qty: c.qty + 1 } : c)))
                          }
                          className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 dark:border-slate-700"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}

                  <div className="space-y-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFulfillmentType('delivery')}
                        className={`flex-1 rounded-lg py-1.5 font-semibold ${
                          fulfillmentType === 'delivery'
                            ? 'bg-slate-900 text-white dark:bg-teal-700'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        توصيل (15 ج.م)
                      </button>
                      <button
                        type="button"
                        onClick={() => setFulfillmentType('pickup')}
                        className={`flex-1 rounded-lg py-1.5 font-semibold ${
                          fulfillmentType === 'pickup'
                            ? 'bg-slate-900 text-white dark:bg-teal-700'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        استلام بالمتجر
                      </button>
                    </div>
                    {fulfillmentType === 'delivery' && (
                      <input
                        type="text"
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        placeholder="عنوان التوصيل ببرهمتوش"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                    )}
                    <div className="flex justify-between pt-2 text-sm font-extrabold">
                      <span>الإجمالي النهائي</span>
                      <span className="font-mono text-teal-700 dark:text-teal-400 tabular-nums">
                        {cartSubtotal + (fulfillmentType === 'delivery' ? 15 : 0)} ج.م
                      </span>
                    </div>
                    <button
                      onClick={checkout}
                      className="w-full rounded-xl bg-amber-400 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-500"
                    >
                      إتمام الطلب وإصدار الفاتورة
                    </button>
                  </div>
                </div>
              )}
            </aside>
          </section>

          {/* Product Quick Detail Modal (PDP) */}
          {selectedProduct && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
              <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
                  <span className="text-xs font-bold text-teal-700 dark:text-teal-400">
                    {selectedProduct.store_category} · {selectedProduct.category}
                  </span>
                  <button
                    onClick={() => setSelectedProduct(null)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid gap-5 p-5 sm:grid-cols-2">
                  <div className="overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-950">
                    {selectedProduct.image_url ? (
                      <img
                        src={selectedProduct.image_url}
                        alt={selectedProduct.name}
                        referrerPolicy="no-referrer"
                        className="h-48 w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-48 items-center justify-center text-slate-400">
                        <Store className="h-10 w-10" />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col justify-between space-y-3">
                    <div>
                      <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                        {selectedProduct.name}
                      </h3>
                      <div className="mt-1 text-xs text-slate-500">
                        يباع من: <strong>{selectedProduct.store_name}</strong> ({selectedProduct.store_address})
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {selectedProduct.description || 'منتج متوفر ضمن متاجر برهمتوش الموثقة.'}
                      </p>
                    </div>
                    <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                          {selectedProduct.effective_price} ج.م
                        </span>
                        {selectedProduct.discount_price !== null && selectedProduct.discount_price < selectedProduct.price && (
                          <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                            {selectedProduct.price} ج.م
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        المتاح بالمخزون: {selectedProduct.stock} {selectedProduct.unit} · التجهيز {selectedProduct.prep_time_min} دقيقة
                      </div>
                      <button
                        type="button"
                        disabled={selectedProduct.stock <= 0}
                        onClick={() => {
                          addToCart(selectedProduct);
                          setSelectedProduct(null);
                        }}
                        className="w-full rounded-xl bg-amber-400 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-500 disabled:opacity-40"
                      >
                        أضف إلى السلة الآن
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {mode === 'transport' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: 'كل المركبات' },
                { id: 'tuktuk', label: 'توكتوك' },
                { id: 'car', label: 'سيارة' },
                { id: 'intercity', label: 'خطوط المدن' },
                { id: 'scheduled', label: 'مجدولة' },
              ].map((vf) => (
                <button
                  key={vf.id}
                  onClick={() => setVehicleFilter(vf.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    vehicleFilter === vf.id
                      ? 'bg-sky-700 text-white'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {vf.label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={tripSearch}
                onChange={(e) => setTripSearch(e.target.value)}
                placeholder="بحث بالانطلاق أو الوجهة..."
                className="h-9 rounded-lg border border-slate-300 bg-white pr-8 pl-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user) return onOpenAuth();
                try {
                  const res = await apiFetch<{ request_code: string }>('/api/transport/requests', {
                    method: 'POST',
                    body: JSON.stringify({ vehicle_type: vehicleType, origin, destination, notes: tripNotes }),
                  });
                  setOrigin('');
                  setDestination('');
                  setTripNotes('');
                  setNotice(`تم نشر طلب الرحلة ${res.request_code}. بانتظار عروض الأجرة من السائقين.`);
                  loadAll();
                } catch (err: unknown) {
                  setNotice(err instanceof Error ? err.message : 'تعذر طلب الرحلة');
                }
              }}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="flex items-center gap-2 font-display text-base font-bold">
                <Car className="h-4 w-4 text-sky-600" />
                طلب رحلة (الأجرة يحددها السائق)
              </h2>
              <p className="text-[11px] leading-relaxed text-slate-500">
                قاعدة التسعير المعتمدة: السائق هو الذي يقترح أجرة الرحلة، وتقبلها أو ترفضها، وبعد الموافقة يُثبّت السعر ولا يتغير إلا بموافقة الطرفين.
              </p>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="tuktuk">توكتوك (داخل القرية)</option>
                <option value="car">سيارة ملاكي</option>
                <option value="intercity">خطوط المدن (السنبلاوين / المنصورة)</option>
                <option value="scheduled">رحلة مجدولة</option>
              </select>
              <input
                type="text"
                required
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="نقطة الانطلاق"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                required
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="الوجهة المطلوبة"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={tripNotes}
                onChange={(e) => setTripNotes(e.target.value)}
                placeholder="ملاحظات (عدد الركاب، حقائب...)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button type="submit" className="w-full rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white dark:bg-sky-700">
                نشر طلب الرحلة
              </button>
            </form>

            <div className="space-y-4 lg:col-span-8">
              {filteredTrips.map((t) => {
                const id = Number(t.id);
                const bids = (t.bids as Array<Record<string, unknown>>) || [];
                const isOwner = user && Number(t.passenger_user_id) === user.id;
                return (
                  <div key={id} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-sky-700 dark:text-sky-400">{String(t.request_code)}</span>
                        <span className="mx-2 text-xs text-slate-400">·</span>
                        <span className="text-xs font-semibold">{String(t.vehicle_type)}</span>
                      </div>
                      <span className="text-xs font-semibold text-amber-600">
                        {t.fare_locked ? (
                          <span className="inline-flex items-center gap-1">
                            <Lock className="h-3.5 w-3.5" /> السعر مثبت: {Number(t.agreed_fare)} ج.م ({String(t.status)})
                          </span>
                        ) : (
                          'مفتوح لعروض السائقين'
                        )}
                      </span>
                    </div>
                    <div className="mt-2 text-sm font-bold">
                      من: {String(t.origin)} ← إلى: {String(t.destination)}
                    </div>
                    {Boolean(t.notes) && <p className="mt-1 text-xs text-slate-500">{String(t.notes)}</p>}

                    {/* Driver Bids */}
                    <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      {bids.map((b) => (
                        <div key={Number(b.id)} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950">
                          <div>
                            <span className="font-bold">{String(b.driver_name)}</span> · وصول خلال {Number(b.eta_minutes)} د
                            {Boolean(b.note) && <div className="text-[11px] text-slate-500">{String(b.note)}</div>}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                              {Number(b.proposed_fare)} ج.م
                            </span>
                            {isOwner && !t.fare_locked && (
                              <button
                                onClick={async () => {
                                  await apiFetch(`/api/transport/requests/${id}/accept-bid`, {
                                    method: 'POST',
                                    body: JSON.stringify({ bid_id: b.id }),
                                  });
                                  setNotice('تم قبول عرض السائق وتثبيت الأجرة المتفق عليها.');
                                  loadAll();
                                }}
                                className="rounded-md bg-teal-700 px-2.5 py-1 text-white"
                              >
                                قبول وتثبيت
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Driver Bid Input */}
                    {!t.fare_locked && user && (
                      <div className="mt-3 flex gap-2">
                        <input
                          type="number"
                          value={bidAmountMap[id] || ''}
                          onChange={(e) => setBidAmountMap({ ...bidAmountMap, [id]: e.target.value })}
                          placeholder="أجرة السائق المقترحة (ج.م)"
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <button
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/transport/requests/${id}/bid`, {
                                method: 'POST',
                                body: JSON.stringify({ proposed_fare: Number(bidAmountMap[id]) }),
                              });
                              setBidAmountMap({ ...bidAmountMap, [id]: '' });
                              loadAll();
                            } catch (err: unknown) {
                              setNotice(err instanceof Error ? err.message : 'يتطلب ملف سائق بالغ مرخص');
                            }
                          }}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-amber-600"
                        >
                          تقديم عرض سائق
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {filteredTrips.length === 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  لا توجد رحلات مطابقة حاليًا.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
