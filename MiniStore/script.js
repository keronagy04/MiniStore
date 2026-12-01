"use strict";

/* =========================================================
   SUPABASE CONFIGURATION
========================================================= */

const SUPABASE_URL = "https://iaedpepyqnrttekkfrbb.supabase.co";
const SUPABASE_KEY = "sb_publishable_p7EE5fu5RZVHiUTMsbi-yg_1YWmcJX_";

// null when the SDK could not be downloaded. The rest of the page keeps working.
const supabaseClient = window.supabase
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
    : null;

const REQUEST_TIMEOUT_MS = 15000;
const SDK_ERROR = "Could not reach the store service. Please refresh the page.";

/* =========================================================
   PRODUCTS PRESENTATION DATA
   Price and stock are always loaded from Supabase.
========================================================= */

const productPresentation = [
    {
        id: 1,
        category: "Electronics",
        oldPrice: 1799,
        rating: 4.8,
        reviews: 124,
        image: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=700",
        description: "Enjoy your favorite music with these wireless headphones."
    },
    {
        id: 2,
        category: "Electronics",
        oldPrice: 2699,
        rating: 4.7,
        reviews: 98,
        image: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=700",
        description: "A smart watch designed for your everyday lifestyle."
    },
    {
        id: 3,
        category: "Accessories",
        oldPrice: 1099,
        rating: 4.6,
        reviews: 76,
        image: "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=700",
        description: "A practical backpack for work, school and travel."
    },
    {
        id: 4,
        category: "Accessories",
        oldPrice: 1499,
        rating: 4.5,
        reviews: 62,
        image: "https://images.unsplash.com/photo-1524805444758-089113d48a6d?w=700",
        description: "A minimalist watch with a timeless design."
    },
    {
        id: 5,
        category: "Electronics",
        oldPrice: 1299,
        rating: 4.7,
        reviews: 85,
        image: "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?w=700",
        description: "Portable wireless speaker with powerful sound."
    },
    {
        id: 6,
        category: "Fashion",
        oldPrice: 799,
        rating: 4.4,
        reviews: 54,
        image: "https://images.unsplash.com/photo-1511499767150-a48a237f0083?w=700",
        description: "Classic sunglasses for a clean everyday look."
    },
    {
        id: 7,
        category: "Electronics",
        oldPrice: 2099,
        rating: 4.9,
        reviews: 145,
        image: "https://images.unsplash.com/photo-1595225476474-87563907a212?w=700",
        description: "Mechanical keyboard designed for a satisfying typing experience."
    },
    {
        id: 8,
        category: "Accessories",
        oldPrice: 549,
        rating: 4.3,
        reviews: 41,
        image: "https://images.unsplash.com/photo-1627123424574-724758594e93?w=700",
        description: "A compact wallet for your everyday essentials."
    }
];

/* =========================================================
   APPLICATION STATE
========================================================= */

let currentUser = null;
let products = [];
let cart = [];
let activeCategory = "All";
let authMode = "login";
let productsLoaded = false;
let isPlacingOrder = false;

const CART_KEY = "ministore_cart";

const $ = id => document.getElementById(id);

function money(value) {
    return new Intl.NumberFormat("en-EG", {
        style: "currency",
        currency: "EGP",
        maximumFractionDigits: 2
    }).format(Number(value || 0));
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function showToast(message) {
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(showToast.timeout);
    showToast.timeout = setTimeout(() => {
        toast.classList.remove("show");
    }, 3000);
}

/* =========================================================
   AUTHENTICATION
========================================================= */

function openAuth(mode) {
    authMode = mode;

    $("authTitle").textContent =
        mode === "login" ? "Welcome Back" : "Create Account";

    $("authSubmitBtn").textContent =
        mode === "login" ? "Login" : "Register";

    $("authSwitch").innerHTML = mode === "login"
        ? `Don't have an account? <a href="#" id="switchAuth">Register</a>`
        : `Already have an account? <a href="#" id="switchAuth">Login</a>`;

    $("switchAuth").onclick = event => {
        event.preventDefault();
        openAuth(authMode === "login" ? "register" : "login");
    };

    $("authModal").classList.add("active");
}

function updateAuthUI(user) {
    const previousUserId = currentUser?.id ?? null;
    const userId = user?.id ?? null;
    currentUser = user;

    $("loginBtn").hidden = !!user;
    $("registerBtn").hidden = !!user;
    $("logoutBtn").hidden = !user;
    $("userEmail").textContent = user?.email || "";

    // Token refreshes fire auth events too; only react to a change of user.
    if (previousUserId === userId) return;

    loadCart();

    if (user) {
        mergeGuestCart();
        if (!$("email").value) $("email").value = user.email || "";
    } else {
        $("checkoutForm").reset();
        $("checkoutModal").classList.remove("active");
    }

    renderCart();
    loadOrders();
}

function initializeAuth() {
    if (!supabaseClient) return;

    // Fires INITIAL_SESSION (restored session), SIGNED_IN and SIGNED_OUT.
    // setTimeout avoids calling Supabase from inside its own auth lock.
    supabaseClient.auth.onAuthStateChange((_event, session) => {
        setTimeout(() => updateAuthUI(session?.user || null), 0);
    });
}

$("loginBtn").addEventListener("click", () => openAuth("login"));
$("registerBtn").addEventListener("click", () => openAuth("register"));

$("logoutBtn").addEventListener("click", async () => {
    if (!supabaseClient) return showToast(SDK_ERROR);

    const { error } = await supabaseClient.auth.signOut();

    if (error) {
        showToast(error.message);
        return;
    }

    showToast("Logged out successfully");
});

$("closeAuth").addEventListener("click", () => {
    $("authModal").classList.remove("active");
});

$("authForm").addEventListener("submit", async event => {
    event.preventDefault();

    if (!supabaseClient) return showToast(SDK_ERROR);

    const email = $("authEmail").value.trim();
    const password = $("authPassword").value;

    const submitButton = $("authSubmitBtn");
    submitButton.disabled = true;

    try {
        let result;

        if (authMode === "register") {
            result = await supabaseClient.auth.signUp({
                email,
                password,
                options: { emailRedirectTo: window.location.origin }
            });
        } else {
            result = await supabaseClient.auth.signInWithPassword({
                email,
                password
            });
        }

        if (result.error) {
            throw result.error;
        }

        if (authMode === "register" && !result.data.session) {
            showToast("Check your email to confirm your account.");
        } else {
            $("authModal").classList.remove("active");
            $("authForm").reset();
            showToast(
                authMode === "register"
                    ? "Account created successfully"
                    : "Welcome back"
            );
        }
    } catch (error) {
        showToast(error.message || "Authentication failed");
    } finally {
        submitButton.disabled = false;
    }
});

/* =========================================================
   PRODUCTS
========================================================= */

function showProductsError() {
    // Keep already displayed products if only a refresh failed.
    if (productsLoaded) {
        showToast("Could not refresh products");
        return;
    }

    $("productsGrid").innerHTML = `
        <div class="empty-message">
            <p>Could not load products. Please try again later.</p>
            <button type="button" class="add-btn" onclick="loadProducts()">Retry</button>
        </div>`;
}

async function loadProducts() {
    if (!supabaseClient) return showProductsError();

    if (!productsLoaded) {
        $("productsGrid").innerHTML =
            '<p class="loading">Loading products...</p>';
    }

    let response;

    try {
        response = await supabaseClient
            .from("products")
            .select("id, name, price, stock")
            .order("id")
            .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
    } catch (error) {
        response = { error };
    }

    const { data, error } = response;

    if (error) {
        console.error(error);
        showProductsError();
        return;
    }

    products = (data || []).map(item => {
        const presentation = productPresentation.find(
            product => Number(product.id) === Number(item.id)
        );

        return {
            ...presentation,
            id: Number(item.id),
            name: item.name,
            price: Number(item.price),
            stock: Number(item.stock)
        };
    });

    productsLoaded = true;

    if (!products.some(p => (p.category || "Other") === activeCategory)) {
        activeCategory = "All";
    }

    renderCategories();
    renderProducts();
    renderCart();
}

function renderCategories() {
    const categories = [
        "All",
        ...new Set(products.map(product => product.category || "Other"))
    ];

    $("categories").innerHTML = categories.map(category => `
        <button
            type="button"
            class="category ${category === activeCategory ? "active" : ""}"
            data-category="${escapeHTML(category)}">
            ${escapeHTML(category)}
        </button>
    `).join("");

    document.querySelectorAll(".category").forEach(button => {
        button.addEventListener("click", () => {
            activeCategory = button.dataset.category;
            renderCategories();
            renderProducts();
        });
    });
}

function getVisibleProducts() {
    const search = $("searchInput").value.trim().toLowerCase();

    let result = products.filter(product => {
        const matchesCategory =
            activeCategory === "All" ||
            (product.category || "Other") === activeCategory;

        const matchesSearch =
            String(product.name || "").toLowerCase().includes(search);

        return matchesCategory && matchesSearch;
    });

    const sort = $("sortSelect").value;

    if (sort === "low") {
        result.sort((a, b) => a.price - b.price);
    } else if (sort === "high") {
        result.sort((a, b) => b.price - a.price);
    } else if (sort === "rating") {
        result.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    }

    return result;
}

function renderProducts() {
    // Typing or sorting before data arrives must not show "No products found".
    if (!productsLoaded) return;

    const visible = getVisibleProducts();

    if (!visible.length) {
        $("productsGrid").innerHTML =
            '<p class="empty-message">No products found.</p>';
        return;
    }

    $("productsGrid").innerHTML = visible.map(product => `
        <article class="product-card">
            <div class="product-image"
                 onclick="openProduct(${product.id})">
                <img
                    src="${escapeHTML(product.image || "")}"
                    alt="${escapeHTML(product.name)}"
                    loading="lazy">
            </div>

            <div class="product-info">
                <span class="product-category">
                    ${escapeHTML(product.category || "Product")}
                </span>

                <h3>${escapeHTML(product.name)}</h3>

                <div class="rating">
                    ★ ${Number(product.rating || 0).toFixed(1)}
                    <span>(${Number(product.reviews || 0)} reviews)</span>
                </div>

                <div class="price-row">
                    <div>
                        <span class="price">${money(product.price)}</span>
                        ${product.oldPrice > product.price
                            ? `<span class="old-price">${money(product.oldPrice)}</span>`
                            : ""}
                    </div>

                    <button
                        type="button"
                        class="add-btn"
                        onclick="addToCart(${product.id})"
                        ${product.stock <= 0 ? "disabled" : ""}>
                        ${product.stock <= 0 ? "Sold Out" : "Add +"}
                    </button>
                </div>

                <p class="stock">
                    ${product.stock > 0
                        ? `${product.stock} available`
                        : "Out of stock"}
                </p>
            </div>
        </article>
    `).join("");
}

$("searchInput").addEventListener("input", renderProducts);
$("sortSelect").addEventListener("change", renderProducts);

function openProduct(id) {
    const product = products.find(item => item.id === Number(id));

    if (!product) return;

    $("productDetails").innerHTML = `
        <img class="product-detail-image"
             src="${escapeHTML(product.image || "")}"
             alt="${escapeHTML(product.name)}">

        <span class="product-category">
            ${escapeHTML(product.category || "")}
        </span>

        <h2>${escapeHTML(product.name)}</h2>

        <p class="rating">★ ${Number(product.rating || 0).toFixed(1)}</p>

        <p class="product-detail-description">
            ${escapeHTML(product.description || "")}
        </p>

        <h3 class="price">${money(product.price)}</h3>

        <p class="stock">
            ${product.stock > 0 ? `${product.stock} available` : "Out of stock"}
        </p>

        <button type="button" class="btn btn-primary full-width"
                onclick="addToCart(${product.id})"
                ${product.stock <= 0 ? "disabled" : ""}>
            Add to Cart
        </button>
    `;

    $("productModal").classList.add("active");
}

$("closeProduct").addEventListener("click", () => {
    $("productModal").classList.remove("active");
});

/* =========================================================
   CART
========================================================= */

function getCartKey() {
    return currentUser
        ? `${CART_KEY}_${currentUser.id}`
        : `${CART_KEY}_guest`;
}

function readCart(key) {
    try {
        const stored = JSON.parse(localStorage.getItem(key) || "[]");

        return Array.isArray(stored)
            ? stored.filter(item =>
                Number.isInteger(item?.productId) &&
                Number.isInteger(item?.quantity) &&
                item.quantity > 0)
            : [];
    } catch {
        return [];
    }
}

function loadCart() {
    cart = readCart(getCartKey());
}

function saveCart() {
    try {
        localStorage.setItem(getCartKey(), JSON.stringify(cart));
    } catch (error) {
        console.warn("Cart could not be saved", error);
    }
}

// Items added before logging in move into the user's own cart.
function mergeGuestCart() {
    const guestKey = `${CART_KEY}_guest`;
    const guestCart = readCart(guestKey);

    if (!guestCart.length) return;

    guestCart.forEach(guest => {
        const existing = cart.find(item => item.productId === guest.productId);

        if (existing) {
            existing.quantity = Math.max(existing.quantity, guest.quantity);
        } else {
            cart.push(guest);
        }
    });

    saveCart();

    try {
        localStorage.removeItem(guestKey);
    } catch (error) {
        console.warn(error);
    }
}

function addToCart(id) {
    const product = products.find(item => item.id === Number(id));

    if (!product || product.stock <= 0) {
        showToast("Product is out of stock");
        return;
    }

    const existing = cart.find(item => item.productId === product.id);

    if (existing) {
        if (existing.quantity >= product.stock) {
            showToast("You reached the available stock");
            return;
        }

        existing.quantity++;
    } else {
        cart.push({
            productId: product.id,
            quantity: 1
        });
    }

    saveCart();
    renderCart();
    $("productModal").classList.remove("active");
    showToast("Product added to cart");
}

function changeQuantity(id, amount) {
    const item = cart.find(entry => entry.productId === Number(id));
    const product = products.find(entry => entry.id === Number(id));

    if (!item || !product) return;

    const next = item.quantity + amount;

    if (next <= 0) {
        cart = cart.filter(entry => entry.productId !== Number(id));
    } else if (amount > 0 && next > product.stock) {
        showToast("Not enough stock available");
        return;
    } else {
        item.quantity = next;
    }

    saveCart();
    renderCart();
}

function removeFromCart(id) {
    cart = cart.filter(item => item.productId !== Number(id));
    saveCart();
    renderCart();
}

function cartTotal() {
    return cart.reduce((total, item) => {
        const product = products.find(p => p.id === item.productId);
        return total + (product ? product.price * item.quantity : 0);
    }, 0);
}

function renderCart() {
    $("cartCount").textContent = cart.reduce(
        (total, item) => total + item.quantity, 0
    );

    $("cartTotal").textContent = money(cartTotal());
    $("checkoutTotal").textContent = money(cartTotal());

    if (!cart.length) {
        $("cartItems").innerHTML =
            '<p class="empty-message">Your cart is empty.</p>';
        return;
    }

    $("cartItems").innerHTML = cart.map(item => {
        const product = products.find(p => p.id === item.productId);

        // Keep unknown items visible so they can be removed.
        if (!product) {
            if (!productsLoaded) return "";

            return `
                <div class="cart-item">
                    <span></span>
                    <h4>Product no longer available</h4>
                    <button type="button" class="remove-btn"
                            onclick="removeFromCart(${Number(item.productId)})">
                        Remove
                    </button>
                </div>
            `;
        }

        return `
            <div class="cart-item">
                <img src="${escapeHTML(product.image || "")}"
                     alt="${escapeHTML(product.name)}">

                <div>
                    <h4>${escapeHTML(product.name)}</h4>
                    <p class="price">${money(product.price * item.quantity)}</p>

                    <div class="quantity-controls">
                        <button type="button" onclick="changeQuantity(${product.id}, -1)">−</button>
                        <span>${item.quantity}</span>
                        <button type="button" onclick="changeQuantity(${product.id}, 1)">+</button>
                    </div>
                    ${item.quantity > product.stock
                        ? `<p class="stock">Only ${product.stock} available</p>`
                        : ""}
                </div>

                <button type="button" class="remove-btn"
                        onclick="removeFromCart(${product.id})">
                    Remove
                </button>
            </div>
        `;
    }).join("");
}

$("cartBtn").addEventListener("click", () => {
    $("cartPanel").classList.add("active");
    $("cartOverlay").classList.add("active");
});

function closeCart() {
    $("cartPanel").classList.remove("active");
    $("cartOverlay").classList.remove("active");
}

$("closeCart").addEventListener("click", closeCart);
$("cartOverlay").addEventListener("click", closeCart);

/* =========================================================
   CHECKOUT AND PLACE ORDER
========================================================= */

$("checkoutBtn").addEventListener("click", () => {
    if (!cart.length) {
        showToast("Your cart is empty");
        return;
    }

    if (!currentUser) {
        closeCart();
        openAuth("login");
        showToast("Please login before checkout");
        return;
    }

    $("checkoutTotal").textContent = money(cartTotal());
    $("checkoutModal").classList.add("active");
    closeCart();
});

$("closeCheckout").addEventListener("click", () => {
    $("checkoutModal").classList.remove("active");
});

async function submitOrderToSupabase(orderData, items) {
    if (!currentUser) {
        throw new Error("Please login before placing an order");
    }

    const { data, error } = await supabaseClient.rpc("place_order", {
        p_customer_name: orderData.customerName,
        p_phone: orderData.phone,
        p_email: orderData.email,
        p_address: orderData.address,
        p_notes: orderData.notes || "",
        p_items: items
    });

    if (error) throw error;

    if (!data || !data.success) {
        throw new Error("Order could not be completed");
    }

    return data;
}

$("checkoutForm").addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentUser) {
        showToast("Please login first");
        $("checkoutModal").classList.remove("active");
        openAuth("login");
        return;
    }

    if (!cart.length) {
        showToast("Your cart is empty");
        return;
    }

    if (isPlacingOrder) return;

    if (!supabaseClient) return showToast(SDK_ERROR);

    // Snapshot, so changes made while the request is pending are not lost.
    const ownerKey = getCartKey();
    const items = cart.map(item => ({
        productId: Number(item.productId),
        quantity: Number(item.quantity)
    }));

    isPlacingOrder = true;
    const button = $("placeOrderBtn");
    button.disabled = true;
    button.textContent = "Processing...";

    try {
        const orderData = {
            customerName: $("customerName").value.trim(),
            phone: $("phone").value.trim(),
            email: $("email").value.trim(),
            address: $("address").value.trim(),
            notes: $("notes").value.trim()
        };

        if (!orderData.customerName || !orderData.phone || !orderData.address) {
            throw new Error("Name, phone and address are required");
        }

        const result = await submitOrderToSupabase(orderData, items);

        // Reached only on success: remove exactly what was ordered.
        const remaining = readCart(ownerKey)
            .map(item => {
                const ordered = items.find(i => i.productId === item.productId);
                return { ...item, quantity: item.quantity - (ordered?.quantity || 0) };
            })
            .filter(item => item.quantity > 0);

        try {
            localStorage.setItem(ownerKey, JSON.stringify(remaining));
        } catch (error) {
            console.warn(error);
        }

        if (getCartKey() === ownerKey) cart = remaining;
        renderCart();

        $("checkoutForm").reset();
        $("checkoutModal").classList.remove("active");

        showToast(`Order placed successfully! #${result.order_id}`);

        await Promise.all([loadProducts(), loadOrders()]);
    } catch (error) {
        console.error("Checkout error:", error);
        showToast(error.message || "Could not place your order");
        await loadProducts(); // show current stock; the cart is left untouched
    } finally {
        isPlacingOrder = false;
        button.disabled = false;
        button.textContent = "Place Order";
    }
});

/* =========================================================
   USER ORDERS
========================================================= */

async function loadOrders() {
    const userId = currentUser?.id;

    if (!userId || !supabaseClient) {
        $("ordersList").innerHTML =
            "<p>Please login to view your orders.</p>";
        return;
    }

    $("ordersList").innerHTML =
        '<p class="loading">Loading your orders...</p>';

    const { data, error } = await supabaseClient
        .from("orders")
        .select(`
            id,
            customer_name,
            total,
            status,
            created_at,
            order_items (
                product_name,
                unit_price,
                quantity,
                subtotal
            )
        `)
        .eq("user_id", userId)
        .order("created_at", { ascending: false });

    // The user logged out or switched while this request was running.
    if (currentUser?.id !== userId) return;

    if (error) {
        console.error(error);
        $("ordersList").innerHTML =
            "<p>Could not load orders. Please try again.</p>";
        return;
    }

    if (!data || data.length === 0) {
        $("ordersList").innerHTML =
            '<p class="empty-message">You have no orders yet.</p>';
        return;
    }

    $("ordersList").innerHTML = data.map(order => `
        <article class="order-card">
            <h3>Order #${escapeHTML(order.id)}</h3>

            <p>Customer: ${escapeHTML(order.customer_name)}</p>

            <p>Status: ${escapeHTML(order.status)}</p>

            <p>Date: ${new Date(order.created_at).toLocaleString()}</p>

            <div class="order-items">
                ${(order.order_items || []).map(item => `
                    <div>
                        ${escapeHTML(item.product_name)}
                        × ${Number(item.quantity)}
                        — ${money(item.subtotal)}
                    </div>
                `).join("")}
            </div>

            <p class="order-total">
                Total: ${money(order.total)}
            </p>
        </article>
    `).join("");
}

/* =========================================================
   INITIALIZATION
========================================================= */

function initializeStore() {
    loadCart();
    renderCart();
    initializeAuth();   // independent: an auth problem never blocks products
    loadProducts();
}

initializeStore();