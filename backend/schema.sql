CREATE TABLE IF NOT EXISTS content_items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('book', 'post', 'section', 'settings')),
  data TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_content_public ON content_items(kind, status, sort_order);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved')),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews(status, created_at);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  book_title TEXT NOT NULL,
  email TEXT NOT NULL,
  mobile TEXT NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'IRT',
  authority TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  ref_id TEXT,
  download_token TEXT UNIQUE,
  download_expires_at TEXT,
  download_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  paid_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_download ON orders(download_token, download_expires_at);

INSERT OR IGNORE INTO content_items VALUES
('site-settings','settings','{"heroEyebrow":"منابع معتبر، بیان روان فارسی","heroTitle":"کتاب‌های تخصصی را شفاف‌تر و عمیق‌تر بخوانید","heroDescription":"Chi Translating کتاب‌ها و ترجمه‌های حوزهٔ طب چینی، چی‌گونگ و حکمت تائو را در یک کتابخانهٔ منظم ارائه می‌دهد.","libraryTitle":"عنوان‌های موجود در برنامهٔ ترجمه و انتشار","footerDescription":"مرجعی فارسی برای معرفی و ارائهٔ ترجمه‌های تخصصی طب چینی، چی‌گونگ و متون کلاسیک.","aboutDescription":"خواننده پیش از خرید ترجمهٔ هر کتاب، مشخصات، وضعیت ترجمه، فهرست مطالب و نمونه را شفاف می‌بیند."}','published',0,datetime('now'),datetime('now')),
('book-chinese-medical-qigong','book','{"title":"Chinese Medical QiGong","author":"","category":"چی‌گونگ پزشکی","translationStatus":"اطلاعات تکمیلی به‌زودی","shortDescription":"جزئیات ترجمه، نمونهٔ مطالعه، قیمت و شیوهٔ تهیهٔ این عنوان از پنل مدیریت تکمیل می‌شود.","price":"","cover":"olive"}','published',1,datetime('now'),datetime('now')),
('book-awaken-healing-energy','book','{"title":"Awaken_The_Healing_Energy_Through_Tao","author":"","category":"تائو و انرژی","translationStatus":"اطلاعات تکمیلی به‌زودی","shortDescription":"جزئیات ترجمه، نمونهٔ مطالعه، قیمت و شیوهٔ تهیهٔ این عنوان از پنل مدیریت تکمیل می‌شود.","price":"","cover":"sage"}','published',2,datetime('now'),datetime('now')),
('book-jerry-alan-johnson','book','{"title":"Chinese Medical Qigong Therapy Jerry Alan Johnson","author":"Jerry Alan Johnson","category":"چی‌گونگ پزشکی","translationStatus":"اطلاعات تکمیلی به‌زودی","shortDescription":"جزئیات ترجمه، نمونهٔ مطالعه، قیمت و شیوهٔ تهیهٔ این عنوان از پنل مدیریت تکمیل می‌شود.","price":"","cover":"ink"}','published',3,datetime('now'),datetime('now')),
('book-chinese-medicine-psychology','book','{"title":"chinese-medicine-psychology","author":"","category":"روان‌شناسی طب چینی","translationStatus":"اطلاعات تکمیلی به‌زودی","shortDescription":"جزئیات ترجمه، نمونهٔ مطالعه، قیمت و شیوهٔ تهیهٔ این عنوان از پنل مدیریت تکمیل می‌شود.","price":"","cover":"mono"}','published',4,datetime('now'),datetime('now')),
('book-giovanni-maciocia-2','book','{"title":"Giovanni_Maciocia_CAcNanjing_The 2","author":"Giovanni Maciocia","category":"طب چینی","translationStatus":"اطلاعات تکمیلی به‌زودی","shortDescription":"عنوان فایل عیناً مطابق فهرست ثبت شده است و نام کامل کتاب از پنل مدیریت قابل ویرایش است.","price":"","cover":"olive-dark"}','published',5,datetime('now'),datetime('now')),
('book-yellow-emperors-classic','book','{"title":"The Yellow Emperor''s Classic of - Maoshing Ni","author":"Maoshing Ni","category":"متون کلاسیک","translationStatus":"اطلاعات تکمیلی به‌زودی","shortDescription":"جزئیات ترجمه، نمونهٔ مطالعه، قیمت و شیوهٔ تهیهٔ این عنوان از پنل مدیریت تکمیل می‌شود.","price":"","cover":"sage-light"}','published',6,datetime('now'),datetime('now'));
