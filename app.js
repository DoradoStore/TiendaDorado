// URL del Google Sheet
const sheetId = '140YqHJYp4Ng-2SXD9uxNr_6BMkID_PSPlgLxNwVSXrA';
const sheetUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx`;

const vendedoresUrl = 'vendedores.json';

let allProducts = [];
let filteredProducts = [];
let categories = new Set();
let sheetNames = [];
let productsData = {}; // Almacenar datos de productos por ID
let cart = []; // Carrito de compras
let sellerInfo = {}; // Información del vendedor
let vendedoresData = {}; // Datos de vendedores del JSON
let sellerStats = {}; // Estadísticas de pedidos por vendedor
let currentPage = 1;
const ITEMS_PER_PAGE = 48;

// Función para convertir enlaces de Google Drive a URLs de thumbnail
function convertGoogleDriveUrl(url) {
    if (!url) return null;

    // Si ya es una URL de thumbnail, retornarla
    if (url.includes('drive.google.com/thumbnail')) {
        return url;
    }

    // Convertir enlace de Google Drive a URL de thumbnail
    const match = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (match && match[1]) {
        const fileId = match[1];
        return `https://drive.google.com/thumbnail?id=${fileId}&sz=w800`;
    }

    // Si no es un enlace de Google Drive, retornar la URL original
    return url;
}

// Función para verificar si una URL parece ser una imagen válida
function isValidImageUrl(url) {
    if (!url) return false;

    // URLs válidas de imágenes
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp'];
    const lowerUrl = url.toLowerCase();

    // Verificar si tiene extensión de imagen
    const hasImageExtension = imageExtensions.some(ext => lowerUrl.includes(ext));

    // Verificar si es una URL de Google Drive thumbnail
    const isGoogleDriveImage = url.includes('drive.google.com/thumbnail');

    // Verificar si es de un servicio de imágenes común
    const isImageService = url.includes('imgur.com') ||
                          url.includes('flickr.com') ||
                          url.includes('cloudinary.com') ||
                          url.includes('unsplash.com') ||
                          url.includes('images.unsplash.com');

    return hasImageExtension || isGoogleDriveImage || isImageService;
}

// Cargar estadísticas de vendedores desde localStorage
function loadSellerStats() {
    try {
        const stored = localStorage.getItem('sellerStats');
        if (stored) {
            sellerStats = JSON.parse(stored);
            console.log('Estadísticas cargadas:', sellerStats);
        } else {
            sellerStats = {};
        }
    } catch (error) {
        console.error('Error al cargar estadísticas:', error);
        sellerStats = {};
    }
}

// Guardar estadísticas de vendedores en localStorage
function saveSellerStats() {
    try {
        localStorage.setItem('sellerStats', JSON.stringify(sellerStats));
        console.log('Estadísticas guardadas:', sellerStats);
    } catch (error) {
        console.error('Error al guardar estadísticas:', error);
    }
}

// Incrementar contador de pedidos para un vendedor
function incrementSellerCount(sellerId, sellerName) {
    if (!sellerStats[sellerId]) {
        sellerStats[sellerId] = {
            id: sellerId,
            name: sellerName,
            orderCount: 0,
            lastOrder: null
        };
    }
    sellerStats[sellerId].orderCount += 1;
    sellerStats[sellerId].lastOrder = new Date().toISOString();
    saveSellerStats();
}

// Exportar estadísticas a archivo JSON
window.exportSellerStats = function() {
    const statsStr = JSON.stringify(sellerStats, null, 2);
    const blob = new Blob([statsStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `estadisticas_vendedores_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
};

// Elementos del DOM
const productsGrid = document.getElementById('productsGrid');
const searchInput = document.getElementById('searchInput');
const categoryFilter = document.getElementById('categoryFilter');
const categorySelect = document.getElementById('categorySelect');
const stats = document.getElementById('stats');
const sheetInfo = document.getElementById('sheetInfo');
const sortSelect = document.getElementById('sortSelect');

// Cargar datos del Google Sheet
async function cargarDatos() {
    try {
        const respuesta = await fetch(sheetUrl);
        if (!respuesta.ok) throw new Error("No se pudo acceder al Google Sheet.");

        const buffer = await respuesta.arrayBuffer();

        // Leer el Excel usando XLSX
        const workbook = XLSX.read(buffer, { type: 'array' });

        // Leer todas las hojas
        allProducts = [];

        const ocultos = (tiendaConfig.catalogos_ocultos || []).map(s => String(s).trim().toLowerCase());
        workbook.SheetNames.forEach(sheetName => {
            if (ocultos.includes(sheetName.trim().toLowerCase())) return;
            const sheet = workbook.Sheets[sheetName];
            const data = XLSX.utils.sheet_to_json(sheet);

            // Agregar nombre de la hoja como categoría si no existe
            data.forEach(row => {
                if (!row.categoria && !row.Categoría && !row.Categoria) {
                    row.categoria = sheetName;
                }
                // Normalizar nombre de categoría
                if (row.categoria) {
                    row.categoria = row.categoria.trim();
                }
                row._hoja = sheetName;
            });

            allProducts = allProducts.concat(data);
        });

        // Mostrar las columnas del primer producto para depuración
        if (allProducts.length > 0) {
            console.log('Columnas disponibles:', Object.keys(allProducts[0]));
        }

        console.log(`Total de productos cargados:`, allProducts.length);
        sheetInfo.textContent = `Cargados ${allProducts.length} productos`;
        
        // Filtrar solo productos activos
        allProducts = allProducts.filter(product => {
            const activeKeys = Object.keys(product).filter(key => 
                key.toLowerCase().includes('activo') || 
                key.toLowerCase().includes('active') ||
                key.toLowerCase().includes('estado') ||
                key.toLowerCase().includes('status')
            );
            
            if (activeKeys.length > 0) {
                const isActive = product[activeKeys[0]];
                // Considerar activo si es true, 'si', 'yes', 'activo', o 1
                return isActive === true || 
                       String(isActive).toLowerCase() === 'si' ||
                       String(isActive).toLowerCase() === 'yes' ||
                       String(isActive).toLowerCase() === 'activo' ||
                       String(isActive).toLowerCase() === 'active' ||
                       isActive === 1;
            }
            
            // Si no hay campo de activo, mostrar todos
            return true;
        });

        console.log(`Productos activos:`, allProducts.length);
        // ID estable por producto (persiste entre renders/filtros/paginas)
        allProducts.forEach((p, i) => { p._pid = 'p' + i; });
        filteredProducts = [...allProducts];
        
        // Extraer categorías únicas
        allProducts.forEach(product => {
            // Intentar encontrar el campo de categoría (puede tener diferentes nombres)
            const categoryKeys = Object.keys(product).filter(key => 
                key.toLowerCase().includes('categoría') || 
                key.toLowerCase().includes('categoria') ||
                key.toLowerCase().includes('category')
            );
            
            if (categoryKeys.length > 0) {
                const categoryValue = product[categoryKeys[0]];
                // Solo agregar si no está vacío y no empieza con __
                if (categoryValue && !String(categoryValue).startsWith('__') && !String(categoryValue).toLowerCase().includes('empty')) {
                    categories.add(categoryValue);
                }
            }
        });

        // Si no hay categorías específicas, usar los nombres de las hojas como categorías
        if (categories.size === 0) {
            const sheetNames = new Set(allProducts.map(p => p._hoja).filter(h => h));
            sheetNames.forEach(name => categories.add(name));
        }

        // Si aún no hay categorías, usar la primera columna que tenga valores variados
        if (categories.size === 0 && allProducts.length > 0) {
            const keys = Object.keys(allProducts[0]);
            keys.forEach(key => {
                const values = allProducts.map(p => p[key]);
                const uniqueValues = new Set(values);
                if (uniqueValues.size > 1 && uniqueValues.size < allProducts.length * 0.8) {
                    values.forEach(v => categories.add(v));
                }
            });
        }

        renderCategories();

        // Restaurar categoría y búsqueda guardadas (el parámetro ?categoria= tiene prioridad)
        const urlParams = new URLSearchParams(window.location.search);
        const urlCat = urlParams.get('categoria');
        const savedCat = localStorage.getItem('tiendaCat') || 'all';
        const savedSearch = localStorage.getItem('tiendaSearch') || '';
        const opciones = [...categorySelect.options].map(o => o.value);
        const catValida = opciones.includes(urlCat) ? urlCat
            : (opciones.includes(savedCat) ? savedCat : 'all');
        if (catValida !== 'all' || savedSearch) {
            categorySelect.value = catValida;
            try { localStorage.setItem('tiendaCat', catValida); } catch (err) {}
            searchInput.value = savedSearch;
            filterByCategory(catValida);
            setActiveCategory(catValida);
        } else {
            renderProducts();
            updateStats();
        }

    } catch (error) {
        console.error("Error al cargar los datos:", error);
        productsGrid.innerHTML = `
            <div class="no-results">
                <p>Error al cargar los productos: ${error.message}</p>
                <p>Por favor, verifica la conexión con el servidor.</p>
            </div>
        `;
    }
}

// Renderizar selector de categorías (dropdown + sidebar)
function renderCategories() {
    const categoryArray = Array.from(categories).filter(c =>
        c &&
        c !== '' &&
        !String(c).startsWith('__') &&
        !String(c).toLowerCase().includes('empty')
    ).sort((a, b) => String(a).localeCompare(String(b), 'es'));

    // Limpiar opciones existentes (excepto "Todos")
    while (categorySelect.options.length > 1) {
        categorySelect.remove(1);
    }

    // Sidebar
    const catList = document.getElementById('categoryList');
    if (catList) {
        catList.querySelectorAll('li[data-cat]:not([data-cat="all"]').forEach(li => li.remove());
        categoryArray.forEach(category => {
            const li = document.createElement('li');
            const a = document.createElement('a');
            a.href = '#';
            a.className = 'cat-link';
            a.dataset.cat = category;
            a.textContent = category;
            a.onclick = () => { selectCategory(category); return false; };
            li.appendChild(a);
            catList.appendChild(li);
        });
    }

    if (categoryArray.length === 0) {
        // Si no hay categorías, ocultar el filtro
        categoryFilter.style.display = 'none';
        return;
    }

    categoryArray.forEach(category => {
        const option = document.createElement('option');
        option.value = category;
        option.textContent = category;
        categorySelect.appendChild(option);
    });

    // Event listener para el cambio de categoría
    categorySelect.addEventListener('change', (e) => {
        try { localStorage.setItem('tiendaCat', e.target.value); } catch (err) {}
        filterByCategory(e.target.value);
        setActiveCategory(e.target.value);
    });
}

// Marcar categoría activa en el sidebar
function setActiveCategory(cat) {
    const catList = document.getElementById('categoryList');
    if (!catList) return;
    catList.querySelectorAll('.cat-link').forEach(a => {
        a.classList.toggle('active', a.dataset.cat === String(cat));
    });
}

// Selección de categoría desde el sidebar
window.selectCategory = function(cat) {
    categorySelect.value = cat;
    try { localStorage.setItem('tiendaCat', cat); } catch (err) {}
    filterByCategory(cat);
    setActiveCategory(cat);
};

// Renderizar productos
function renderProducts() {
    if (filteredProducts.length === 0) {
        productsGrid.innerHTML = `
            <div class="no-results">
                <p>No se encontraron productos que coincidan con tu búsqueda.</p>
            </div>
        `;
        return;
    }

    const totalPages = Math.max(1, Math.ceil(filteredProducts.length / ITEMS_PER_PAGE));
    if (currentPage > totalPages) currentPage = totalPages;
    const sortedItems = sortItems(filteredProducts);
    const pageItems = sortedItems.slice(
        (currentPage - 1) * ITEMS_PER_PAGE,
        currentPage * ITEMS_PER_PAGE
    );

    productsGrid.innerHTML = pageItems.map(product => {
        const keys = Object.keys(product);
        
        // Buscar categoría
        const categoryKeys = keys.filter(key => 
            key.toLowerCase().includes('categoría') || 
            key.toLowerCase().includes('categoria') ||
            key.toLowerCase().includes('category')
        );
        const category = categoryKeys.length > 0 ? product[categoryKeys[0]] : (product._sheetName || 'General');
        
        // Buscar nombre del producto
        const nameKeys = keys.filter(key =>
            key.toLowerCase().includes('nombre') ||
            key.toLowerCase().includes('name') ||
            key.toLowerCase().includes('producto') ||
            key.toLowerCase().includes('product')
        );
        const nameKey = nameKeys.length > 0 ? nameKeys[0] : keys[0];

        // Buscar campo de imagen (imagen, image, img, foto, photo)
        const imageKeys = keys.filter(key =>
            key.toLowerCase().includes('imagen') ||
            key.toLowerCase().includes('image') ||
            key.toLowerCase().includes('img') ||
            key.toLowerCase().includes('foto') ||
            key.toLowerCase().includes('photo')
        );

        // Obtener URLs de imágenes del campo "imagen" separadas por comas
        let images = [];
        if (imageKeys.length > 0) {
            const imageValue = product[imageKeys[0]];
            if (imageValue) {
                // Separar por comas y limpiar espacios
                const imageUrls = String(imageValue).split(',').map(url => url.trim()).filter(url => url);
                // Convertir URLs de Google Drive y filtrar válidas
                images = imageUrls
                    .map(url => convertGoogleDriveUrl(url))
                    .filter(url => url && isValidImageUrl(url));
            }
        }

        // Buscar precio (más flexible)
        const priceKeys = keys.filter(key =>
            key.toLowerCase().includes('precio') ||
            key.toLowerCase().includes('price') ||
            key.toLowerCase().includes('valor') ||
            key.toLowerCase().includes('costo')
        );

        const priceKey = priceKeys.length > 0 ? priceKeys[0] : null;
        let price = null;
        if (priceKey && product[priceKey] !== null && product[priceKey] !== undefined) {
            // Limpiar el precio: remover $, comas y espacios
            const priceString = String(product[priceKey])
                .replace(/[$,]/g, '')
                .trim();
            price = parseFloat(priceString);
            if (isNaN(price)) {
                console.log('Precio inválido:', product[priceKey], '->', priceString, '->', price);
                price = null;
            }
        }

        console.log('Producto:', product[nameKey], 'Precio key:', priceKey, 'Precio:', price);

        // Buscar descripción
        const descKeys = keys.filter(key =>
            key.toLowerCase().includes('descripción') ||
            key.toLowerCase().includes('descripcion') ||
            key.toLowerCase().includes('description') ||
            key.toLowerCase().includes('desc')
        );
        const descKey = descKeys.length > 0 ? descKeys[0] : null;
        const description = descKey && product[descKey] ? product[descKey] : null;
        
        // Filtrar otros detalles excluyendo campos especiales
        const excludedKeys = ['_sheetName', nameKey, ...categoryKeys, ...imageKeys, ...priceKeys, ...descKeys];
        const activeKeys = keys.filter(key =>
            key.toLowerCase().includes('activo') ||
            key.toLowerCase().includes('active') ||
            key.toLowerCase().includes('estado') ||
            key.toLowerCase().includes('status')
        );
        excludedKeys.push(...activeKeys);
        
        // Excluir campos existe, existe_1, existe_2
        const existeKeys = keys.filter(key => 
            key.toLowerCase().includes('existe') && !key.toLowerCase().includes('costo')
        );
        excludedKeys.push(...existeKeys);
        
        // Excluir campos que empiezan con __ o están vacíos
        const emptyKeys = keys.filter(key => 
            key.startsWith('__') || 
            key.toLowerCase().includes('empty')
        );
        excludedKeys.push(...emptyKeys);
        
        const detailKeys = keys.filter(key => !excludedKeys.includes(key));

        const detailsHTML = detailKeys.map(key => {
            const value = product[key];
            // Solo mostrar si tiene valor y no está vacío
            if (value && value !== '' && value !== null && value !== undefined) {
                return `<p><strong>${key}:</strong> ${value}</p>`;
            }
            return '';
        }).filter(html => html !== '').join('');

        // Formatear precio (solo para carrito, no se muestra en tarjeta)
        const formattedPrice = price ? `$${Number(price).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '';

        // Generar HTML del carrusel si hay imágenes
        let imagesHTML = '';
        if (images.length > 0) {
            if (images.length === 1) {
                // Una sola imagen
                imagesHTML = `<img src="${images[0]}" alt="${product[nameKey] || 'Producto'}" class="product-image" onerror="this.style.display='none'; this.onerror=null;">`;
            } else {
                // Múltiples imágenes - carrusel
                const productId = `product-${Math.random().toString(36).substr(2, 9)}`;
                imagesHTML = `
                    <div class="carousel" id="${productId}">
                        <div class="carousel-inner">
                            ${images.map((img, index) => `
                                <div class="carousel-item ${index === 0 ? 'active' : ''}">
                                    <img src="${img}" alt="${product[nameKey] || 'Producto'} ${index + 1}" class="product-image" onerror="this.parentElement.style.display='none'; this.onerror=null;">
                                </div>
                            `).join('')}
                        </div>
                        ${images.length > 1 ? `
                            <button class="carousel-control prev" onclick="event.stopPropagation(); moveCarousel('${productId}', -1)">&#10094;</button>
                            <button class="carousel-control next" onclick="event.stopPropagation(); moveCarousel('${productId}', 1)">&#10095;</button>
                            <div class="carousel-indicators">
                                ${images.map((_, index) => `
                                    <span class="indicator ${index === 0 ? 'active' : ''}" onclick="event.stopPropagation(); goToSlide('${productId}', ${index})"></span>
                                `).join('')}
                            </div>
                        ` : ''}
                    </div>
                `;
            }
        }

        // Generar ID único y estable para el producto y guardar sus datos
        const productCardId = product._pid || `product-card-${Math.random().toString(36).substr(2, 9)}`;
        productsData[productCardId] = {
            id: productCardId,
            name: product[nameKey] || 'Sin nombre',
            category: category,
            price: formattedPrice,
            priceValue: price, // Valor numérico para cálculos en carrito
            description: description,
            images: images,
            allData: product
        };

        return `
            <div class="product-card" onclick="openModal('${productCardId}')">
                ${imagesHTML}
                <h3 class="product-name">${product[nameKey] || 'Sin nombre'}</h3>
                <span class="product-category">${category}</span>
                ${formattedPrice ? `<div class="product-price">${formattedPrice}</div>` : ''}
                <button class="add-to-cart-btn" onclick="event.stopPropagation(); addToCart('${productCardId}')">
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="9" cy="21" r="1"></circle>
                        <circle cx="20" cy="21" r="1"></circle>
                        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
                    </svg>
                    Añadir al carrito
                </button>
            </div>
        `;
    }).join('');

    renderPagination(totalPages);
}

// Buscar un campo del producto por palabras clave
function productField(product, words) {
    const key = Object.keys(product).find(k =>
        words.some(w => k.toLowerCase().includes(w))
    );
    return key ? product[key] : null;
}

// Ordenar productos según el selector "Ordenar por"
function sortItems(items) {
    const mode = sortSelect ? sortSelect.value : 'default';
    if (mode === 'default') return items;

    const priceOf = p => {
        const raw = productField(p, ['precio', 'price', 'valor']);
        const n = parseFloat(String(raw ?? '').replace(/[$,]/g, '').trim());
        return isNaN(n) ? null : n;
    };
    const nameOf = p => String(productField(p, ['nombre', 'name', 'producto', 'product']) ?? '').toLowerCase();
    const cmpPrice = (a, b) => {
        const pa = priceOf(a), pb = priceOf(b);
        if (pa === null && pb === null) return 0;
        if (pa === null) return 1;
        if (pb === null) return -1;
        return pa - pb;
    };

    const sorted = [...items];
    if (mode === 'price-asc') sorted.sort(cmpPrice);
    else if (mode === 'price-desc') sorted.sort((a, b) => cmpPrice(b, a));
    else if (mode === 'name') sorted.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es'));
    return sorted;
}

// Renderizar controles de paginación
function renderPagination(totalPages) {
    const el = document.getElementById('pagination');
    if (!el) return;
    if (totalPages <= 1) {
        el.innerHTML = '';
        return;
    }

    // Ventana de páginas alrededor de la actual
    let pages = [];
    const win = 2;
    for (let p = Math.max(1, currentPage - win); p <= Math.min(totalPages, currentPage + win); p++) {
        pages.push(p);
    }

    let html = `<button ${currentPage === 1 ? 'disabled' : ''} onclick="goToPage(${currentPage - 1})">&#10094; Anterior</button>`;
    if (pages[0] > 1) html += `<button onclick="goToPage(1)">1</button><span class="page-info">…</span>`;
    pages.forEach(p => {
        html += `<button class="${p === currentPage ? 'active' : ''}" onclick="goToPage(${p})">${p}</button>`;
    });
    if (pages[pages.length - 1] < totalPages) html += `<span class="page-info">…</span><button onclick="goToPage(${totalPages})">${totalPages}</button>`;
    html += `<button ${currentPage === totalPages ? 'disabled' : ''} onclick="goToPage(${currentPage + 1})">Siguiente &#10095;</button>`;
    html += `<span class="page-info">Página ${currentPage} de ${totalPages}</span>`;
    el.innerHTML = html;
}

window.goToPage = function(page) {
    const totalPages = Math.max(1, Math.ceil(filteredProducts.length / ITEMS_PER_PAGE));
    if (page < 1 || page > totalPages) return;
    currentPage = page;
    renderProducts();
    updateStats();
    window.scrollTo({ top: document.querySelector('.products-grid').offsetTop - 120, behavior: 'smooth' });
};

// Filtrar por categoría
function filterByCategory(category) {
    currentPage = 1;
    if (category === 'all') {
        filteredProducts = [...allProducts];
    } else {
        filteredProducts = allProducts.filter(product => {
            const categoryKeys = Object.keys(product).filter(key =>
                key.toLowerCase().includes('categoría') ||
                key.toLowerCase().includes('categoria') ||
                key.toLowerCase().includes('category')
            );

            if (categoryKeys.length > 0) {
                return product[categoryKeys[0]] === category;
            }

            // Si no hay campo de categoría específico, buscar en todos los campos y también en el nombre de la hoja
            return Object.values(product).some(value => value === category) || product._sheetName === category;
        });
    }

    // Aplicar filtro de búsqueda si existe
    const searchTerm = searchInput.value.toLowerCase();
    if (searchTerm) {
        filterBySearch(searchTerm);
    } else {
        renderProducts();
        updateStats();
    }
}

// Filtrar por búsqueda
function filterBySearch(searchTerm) {
    currentPage = 1;
    const selectedCategory = categorySelect ? categorySelect.value : 'all';

    let productsToFilter = selectedCategory === 'all' ? [...allProducts] :
        allProducts.filter(product => {
            const categoryKeys = Object.keys(product).filter(key =>
                key.toLowerCase().includes('categoría') ||
                key.toLowerCase().includes('categoria') ||
                key.toLowerCase().includes('category')
            );

            if (categoryKeys.length > 0) {
                return product[categoryKeys[0]] === selectedCategory;
            }
            return Object.values(product).some(value => value === selectedCategory) || product._sheetName === selectedCategory;
        });

    filteredProducts = productsToFilter.filter(product => {
        return Object.values(product).some(value =>
            String(value).toLowerCase().includes(searchTerm)
        );
    });

    renderProducts();
    updateStats();
}

// Actualizar estadísticas
function updateStats() {
    const totalPages = Math.max(1, Math.ceil(filteredProducts.length / ITEMS_PER_PAGE));
    stats.textContent = `Página ${currentPage} de ${totalPages} — ${filteredProducts.length} de ${allProducts.length} productos activos`;
}

// Event listeners
searchInput.addEventListener('input', (e) => {
    try { localStorage.setItem('tiendaSearch', e.target.value); } catch (err) {}
    const searchTerm = e.target.value.toLowerCase();
    filterBySearch(searchTerm);
});

if (sortSelect) {
    sortSelect.addEventListener('change', () => {
        currentPage = 1;
        renderProducts();
        updateStats();
    });
}

// Funciones globales para el carrusel
window.moveCarousel = function(carouselId, direction) {
    const carousel = document.getElementById(carouselId);
    if (!carousel) return;
    
    // Buscar items e indicadores (puede ser del carrusel normal o del modal)
    const items = carousel.querySelectorAll('.carousel-item, .modal-carousel-item');
    const indicators = carousel.querySelectorAll('.indicator, .modal-indicator');
    let currentIndex = 0;
    
    items.forEach((item, index) => {
        if (item.classList.contains('active')) {
            currentIndex = index;
        }
    });
    
    let newIndex = currentIndex + direction;
    if (newIndex < 0) newIndex = items.length - 1;
    if (newIndex >= items.length) newIndex = 0;
    
    items[currentIndex].classList.remove('active');
    if (indicators[currentIndex]) indicators[currentIndex].classList.remove('active');
    items[newIndex].classList.add('active');
    if (indicators[newIndex]) indicators[newIndex].classList.add('active');
};

window.goToSlide = function(carouselId, index) {
    const carousel = document.getElementById(carouselId);
    if (!carousel) return;
    
    // Buscar items e indicadores (puede ser del carrusel normal o del modal)
    const items = carousel.querySelectorAll('.carousel-item, .modal-carousel-item');
    const indicators = carousel.querySelectorAll('.indicator, .modal-indicator');
    
    items.forEach(item => item.classList.remove('active'));
    indicators.forEach(ind => ind.classList.remove('active'));
    
    items[index].classList.add('active');
    if (indicators[index]) indicators[index].classList.add('active');
};

// Función para convertir URL de YouTube a embed
function convertYouTubeUrl(url) {
    if (!url) return null;
    
    // Extraer ID de YouTube de diferentes formatos
    const patterns = [
        /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/,
        /youtube\.com\/shorts\/([^&\n?#]+)/
    ];
    
    for (const pattern of patterns) {
        const match = url.match(pattern);
        if (match && match[1]) {
            return `https://www.youtube.com/embed/${match[1]}`;
        }
    }
    
    // Si es de Google Drive, intentar convertir a preview
    if (url.includes('drive.google.com')) {
        const match = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
        if (match && match[1]) {
            // Google Drive no tiene un endpoint de video embed directo, 
            // pero podemos intentar usar el preview
            return `https://drive.google.com/file/d/${match[1]}/preview`;
        }
    }
    
    // Si no es YouTube, retornar la URL original (puede ser Vimeo u otro)
    return url;
}

// Escapar HTML para insertar datos del Sheet de forma segura
function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Función para abrir el modal
window.openModal = function(productCardId) {
    const modal = document.getElementById('productModal');
    const modalBody = document.getElementById('modalBody');

    // Obtener datos del producto por ID
    const productData = productsData[productCardId];
    if (!productData) {
        console.error('No se encontraron datos del producto:', productCardId);
        return;
    }

    // Buscar campo de video
    const keys = Object.keys(productData.allData);
    const videoKeys = keys.filter(key =>
        key.toLowerCase().includes('video') ||
        key.toLowerCase().includes('vídeo')
    );
    const videoUrl = videoKeys.length > 0 ? productData.allData[videoKeys[0]] : null;
    const isMp4 = videoUrl && /\.mp4($|\?)/i.test(videoUrl);
    const embedVideoUrl = videoUrl && !isMp4 ? convertYouTubeUrl(videoUrl) : null;

    // Generar carrusel para el modal
    let modalCarouselHTML = '';
    if (productData.images && productData.images.length > 0) {
        const modalCarouselId = `modal-carousel-${Math.random().toString(36).substr(2, 9)}`;

        if (productData.images.length === 1) {
            modalCarouselHTML = `
                <div class="modal-carousel">
                    <div class="modal-carousel-inner">
                        <div class="modal-carousel-item active">
                            <img src="${productData.images[0]}" alt="${productData.name}">
                        </div>
                    </div>
                </div>
            `;
        } else {
            modalCarouselHTML = `
                <div class="modal-carousel" id="${modalCarouselId}">
                    <div class="modal-carousel-inner">
                        ${productData.images.map((img, index) => `
                            <div class="modal-carousel-item ${index === 0 ? 'active' : ''}">
                                <img src="${img}" alt="${productData.name} ${index + 1}">
                            </div>
                        `).join('')}
                    </div>
                    <button class="modal-carousel-control prev" onclick="moveCarousel('${modalCarouselId}', -1)">&#10094;</button>
                    <button class="modal-carousel-control next" onclick="moveCarousel('${modalCarouselId}', 1)">&#10095;</button>
                    <div class="modal-carousel-indicators">
                        ${productData.images.map((_, index) => `
                            <span class="modal-indicator ${index === 0 ? 'active' : ''}" onclick="goToSlide('${modalCarouselId}', ${index})"></span>
                        `).join('')}
                    </div>
                </div>
            `;
        }
    }

    // Generar HTML del modal
    modalBody.innerHTML = `
        ${modalCarouselHTML}
        <span class="modal-category">${escapeHtml(productData.category)}</span>
        <h2 class="modal-title">${escapeHtml(productData.name)}</h2>
        ${productData.price ? `<div class="modal-price">${escapeHtml(productData.price)}</div>` : ''}
        ${productData.description ? `<p class="modal-description">${escapeHtml(productData.description)}</p>` : ''}
        ${embedVideoUrl ? `
            <div class="modal-video">
                <iframe src="${embedVideoUrl}?autoplay=0" allowfullscreen></iframe>
            </div>
        ` : ''}
        ${isMp4 ? `
            <div class="modal-video">
                <video src="${videoUrl}" controls playsinline style="width:100%;border-radius:8px;background:#000"></video>
            </div>
        ` : ''}
        ${videoUrl && !embedVideoUrl ? `
            <div class="modal-video-error">
                <p><strong>Video no disponible:</strong> El video requiere permisos adicionales.</p>
                <p><a href="${videoUrl}" target="_blank">Abrir video en nueva pestaña</a></p>
            </div>
        ` : ''}
    `;

    // Mostrar modal después de un pequeño delay para asegurar que el DOM esté listo
    requestAnimationFrame(() => {
        modal.style.display = 'block';
        document.body.style.overflow = 'hidden';
    });
};

// Función para cerrar el modal
window.closeModal = function() {
    const modal = document.getElementById('productModal');
    modal.style.display = 'none';
    document.body.style.overflow = 'auto';
};

// Cerrar modal al hacer click fuera del contenido
window.onclick = function(event) {
    const modal = document.getElementById('productModal');
    if (event.target === modal) {
        closeModal();
    }
};

// Cerrar modal con Escape
document.addEventListener('keydown', function(event) {
    if (event.key === 'Escape') {
        closeModal();
    }
});

// Persistencia del carrito en localStorage
function saveCart() {
    try { localStorage.setItem('tiendaCart', JSON.stringify(cart)); } catch (e) {}
}
function loadCart() {
    try {
        const data = localStorage.getItem('tiendaCart');
        if (data) cart = JSON.parse(data) || [];
    } catch (e) { cart = []; }
}

// Funciones del carrito
window.addToCart = function(productCardId) {
    const product = productsData[productCardId];
    if (!product) return;

    const existingItem = cart.find(item => item.id === productCardId);

    if (existingItem) {
        existingItem.quantity += 1;
    } else {
        cart.push({
            id: productCardId,
            name: product.name,
            price: product.price || 'Precio no disponible',
            priceValue: product.priceValue || 0,
            image: product.images[0] || null,
            quantity: 1
        });
    }

    updateCartCount();
    saveCart();
    renderCart();
    showNotification('Producto agregado al carrito');
};

window.removeFromCart = function(productCardId) {
    cart = cart.filter(item => item.id !== productCardId);
    updateCartCount();
    saveCart();
    renderCart();
};

window.updateQuantity = function(productCardId, change) {
    const item = cart.find(item => item.id === productCardId);
    if (!item) return;
    
    item.quantity += change;
    
    if (item.quantity <= 0) {
        removeFromCart(productCardId);
    } else {
        saveCart();
        renderCart();
    }

    updateCartCount();
};

window.updateCartCount = function() {
    const count = cart.reduce((sum, item) => sum + item.quantity, 0);
    document.getElementById('cartCount').textContent = count;
};

window.openCart = function() {
    const modal = document.getElementById('cartModal');
    modal.style.display = 'block';
    document.body.style.overflow = 'hidden';
    renderCart();
};

window.closeCart = function() {
    const modal = document.getElementById('cartModal');
    modal.style.display = 'none';
    document.body.style.overflow = 'auto';
};

window.clearCart = function() {
    if (cart.length === 0) return;
    
    if (confirm('¿Estás seguro de vaciar el carrito?')) {
        cart = [];
        updateCartCount();
        saveCart();
        renderCart();
    }
};

window.renderCart = function() {
    const cartItemsContainer = document.getElementById('cartItems');
    const cartTotalElement = document.getElementById('cartTotal');
    const sellerNameElement = document.getElementById('sellerName');
    const currentSellerElement = document.getElementById('currentSeller');
    const sellerSelectElement = document.getElementById('sellerSelect');
    const sellerSection = document.querySelector('.cart-seller-section');

    if (cart.length === 0) {
        cartItemsContainer.innerHTML = '<p class="empty-cart">Tu carrito está vacío</p>';
        cartTotalElement.textContent = '$0.00';
        return;
    }

    let total = 0;

    cartItemsContainer.innerHTML = cart.map(item => {
        const itemTotal = item.priceValue * item.quantity;
        total += itemTotal;

        return `
            <div class="cart-item">
                ${item.image ? `<img src="${item.image}" alt="${item.name}">` : '<div class="cart-item-placeholder"></div>'}
                <div class="cart-item-info">
                    <div class="cart-item-name">${item.name}</div>
                    <div class="cart-item-price">${item.price}</div>
                </div>
                <div class="cart-item-quantity">
                    <button onclick="updateQuantity('${item.id}', -1)">-</button>
                    <span>${item.quantity}</span>
                    <button onclick="updateQuantity('${item.id}', 1)">+</button>
                </div>
                <button class="cart-item-remove" onclick="removeFromCart('${item.id}')">&times;</button>
            </div>
        `;
    }).join('');

    cartTotalElement.textContent = `$${total.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    
    // Eliminar botón de cambiar vendedor si existe
    const existingChangeBtn = sellerSection.querySelector('.change-seller-btn');
    if (existingChangeBtn) {
        existingChangeBtn.remove();
    }
    
    // Mostrar vendedor actual o selector
    if (sellerInfo && sellerInfo.name) {
        sellerNameElement.textContent = sellerInfo.name;
        currentSellerElement.style.display = 'flex';
        sellerSelectElement.style.display = 'none';
        
        // Agregar botón para cambiar vendedor
        const changeBtn = document.createElement('button');
        changeBtn.className = 'change-seller-btn';
        changeBtn.textContent = 'Cambiar vendedor';
        changeBtn.onclick = () => {
            currentSellerElement.style.display = 'none';
            sellerSelectElement.style.display = 'block';
            populateSellerSelect();
        };
        sellerSection.appendChild(changeBtn);
    } else {
        currentSellerElement.style.display = 'none';
        sellerSelectElement.style.display = 'block';
        populateSellerSelect();
    }
};

// Función para llenar el selector de vendedores
function populateSellerSelect() {
    const sellerSelect = document.getElementById('sellerSelect');
    sellerSelect.innerHTML = '<option value="">Selecciona un vendedor</option>';
    
    if (vendedoresData.vendedores && vendedoresData.vendedores.length > 0) {
        vendedoresData.vendedores.forEach(vendedor => {
            const option = document.createElement('option');
            option.value = vendedor.id;
            option.textContent = `${vendedor.nombre} (${vendedor.ciudad || 'Sin ciudad'})`;
            option.dataset.phone = vendedor.telefono;
            option.dataset.email = vendedor.email;
            sellerSelect.appendChild(option);
        });
    }
    
    // Agregar opción de vendedor por defecto
    if (vendedoresData.default) {
        const defaultOption = document.createElement('option');
        defaultOption.value = 'default';
        defaultOption.textContent = vendedoresData.default.nombre;
        defaultOption.dataset.phone = vendedoresData.default.telefono;
        sellerSelect.appendChild(defaultOption);
    }
    
    // Event listener para cuando selecciona un vendedor
    sellerSelect.onchange = function() {
        const selectedOption = this.options[this.selectedIndex];
        if (selectedOption.value) {
            sellerInfo = {
                id: selectedOption.value,
                name: selectedOption.textContent,
                phone: selectedOption.dataset.phone,
                email: selectedOption.dataset.email
            };
            try { localStorage.setItem('tiendaSeller', sellerInfo.id); } catch (e) {}
            renderCart();
        }
    };

    // Restaurar vendedor previamente seleccionado
    if (sellerInfo && sellerInfo.id) {
        sellerSelect.value = sellerInfo.id;
    }
}

window.showNotification = function(message) {
    // Crear notificación
    const notification = document.createElement('div');
    notification.className = 'notification';
    notification.textContent = message;
    notification.style.cssText = `
        position: fixed;
        bottom: 100px;
        right: 30px;
        background: #25D366;
        color: white;
        padding: 15px 25px;
        border-radius: 10px;
        box-shadow: 0 4px 15px rgba(0, 0, 0, 0.3);
        z-index: 1000;
        animation: slideIn 0.3s ease;
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'fadeOut 0.3s ease';
        setTimeout(() => notification.remove(), 300);
    }, 2000);
};

// Cargar datos de vendedores del JSON
async function cargarVendedores() {
    try {
        const respuesta = await fetch(vendedoresUrl);
        if (!respuesta.ok) throw new Error("No se encontró el archivo de vendedores");

        vendedoresData = await respuesta.json();
        console.log("Vendedores cargados:", vendedoresData);
    } catch (error) {
        console.error("Error al cargar vendedores:", error);
        // Usar datos por defecto si falla la carga
        vendedoresData = {
            vendedores: [],
            default: {
                nombre: "Ventas Generales",
                telefono: "521234567890"
            }
        };
    }
}

// Detectar información del vendedor de la URL
function detectSellerInfo() {
    const urlParams = new URLSearchParams(window.location.search);
    const sellerId = urlParams.get('vendedor') || urlParams.get('seller') || urlParams.get('v');
    const sellerPhone = urlParams.get('telefono') || urlParams.get('phone') || urlParams.get('tel');
    const sellerName = urlParams.get('nombre') || urlParams.get('name') || urlParams.get('n');
    
    // Resetear sellerInfo
    sellerInfo = {};
    
    if (sellerId && vendedoresData.vendedores) {
        // Buscar vendedor en el JSON por ID
        const vendedor = vendedoresData.vendedores.find(v => v.id === sellerId);
        
        if (vendedor) {
            // Vendedor encontrado en el JSON, usar sus datos
            sellerInfo = {
                id: vendedor.id,
                phone: vendedor.telefono,
                name: vendedor.nombre,
                email: vendedor.email,
                ciudad: vendedor.ciudad
            };
            console.log('Vendedor encontrado en JSON:', sellerInfo);
        } else {
            // Vendedor no encontrado en el JSON, no asignar nada
            console.log('Vendedor ID no encontrado en JSON:', sellerId);
        }
    } else if (sellerPhone && vendedoresData.vendedores) {
        // Buscar vendedor por teléfono en el JSON
        const vendedor = vendedoresData.vendedores.find(v => v.telefono === sellerPhone);
        
        if (vendedor) {
            sellerInfo = {
                id: vendedor.id,
                phone: vendedor.telefono,
                name: vendedor.nombre,
                email: vendedor.email,
                ciudad: vendedor.ciudad
            };
            console.log('Vendedor encontrado por teléfono en JSON:', sellerInfo);
        } else {
            console.log('Vendedor teléfono no encontrado en JSON:', sellerPhone);
        }
    }
    
    // Si no se encontró vendedor, no asignar nada (el usuario deberá seleccionar)
    if (!sellerInfo.id) {
        console.log('No se asignó vendedor, el usuario deberá seleccionar uno');
    }
}

// Generar mensaje de WhatsApp
window.sendToWhatsApp = function() {
    if (cart.length === 0) {
        alert('Tu carrito está vacío');
        return;
    }

    // Verificar que haya un vendedor seleccionado
    if (!sellerInfo || !sellerInfo.phone) {
        alert('Por favor, selecciona un vendedor antes de enviar el pedido');
        return;
    }

    // Verificar que el cliente haya ingresado su nombre
    const customerNameInput = document.getElementById('customerName');
    const customerName = customerNameInput ? customerNameInput.value.trim() : '';

    if (!customerName) {
        alert('Por favor, escribe tu nombre antes de enviar el pedido');
        if (customerNameInput) {
            customerNameInput.focus();
        }
        return;
    }

    const phone = sellerInfo.phone;

    // Generar mensaje
    let message = `🛒 *Nuevo Pedido*\n\n`;
    message += `👤 *Cliente:* ${customerName}\n`;
    message += `📞 *Vendedor:* ${sellerInfo.name || 'No especificado'}\n\n`;
    message += `📦 *Productos:*\n\n`;

    let total = 0;
    cart.forEach((item, index) => {
        const itemTotal = item.priceValue * item.quantity;
        total += itemTotal;
        message += `${index + 1}. *${item.name}*\n`;
        message += `   Cantidad: ${item.quantity}\n`;
        message += `   Precio unitario: ${item.price}\n`;
        message += `   Subtotal: $${itemTotal.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\n\n`;
    });

    message += `💰 *Total: $${total.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}*\n\n`;
    message += `📍 Por favor, envía los detalles de entrega y pago.`;

    // Codificar mensaje para URL
    const encodedMessage = encodeURIComponent(message);

    // Abrir WhatsApp
    const whatsappUrl = `https://wa.me/${phone}?text=${encodedMessage}`;
    window.open(whatsappUrl, '_blank');

    // Incrementar contador de pedidos para este vendedor
    incrementSellerCount(sellerInfo.id, sellerInfo.name);

    // Opcional: Limpiar carrito después de enviar
    // cart = [];
    // updateCartCount();
    // closeCart();
};

// Funciones del modal de estadísticas
window.openStatsModal = function() {
    const modal = document.getElementById('statsModal');
    const statsContent = document.getElementById('statsContent');

    // Generar tabla de estadísticas
    const statsArray = Object.values(sellerStats);

    if (statsArray.length === 0) {
        statsContent.innerHTML = '<p style="text-align: center; color: #666;">No hay estadísticas disponibles aún.</p>';
    } else {
        // Ordenar por número de pedidos (descendente)
        statsArray.sort((a, b) => b.orderCount - a.orderCount);

        let tableHTML = `
            <table class="stats-table">
                <thead>
                    <tr>
                        <th>Vendedor</th>
                        <th>Pedidos</th>
                        <th>Último Pedido</th>
                    </tr>
                </thead>
                <tbody>
        `;

        statsArray.forEach(stat => {
            const lastOrderDate = stat.lastOrder ? new Date(stat.lastOrder).toLocaleString('es-MX') : 'N/A';
            tableHTML += `
                <tr>
                    <td>${stat.name}</td>
                    <td class="stats-count">${stat.orderCount}</td>
                    <td>${lastOrderDate}</td>
                </tr>
            `;
        });

        tableHTML += `
                </tbody>
            </table>
        `;

        statsContent.innerHTML = tableHTML;
    }

    modal.style.display = 'block';
    document.body.style.overflow = 'hidden';
};

window.closeStatsModal = function() {
    const modal = document.getElementById('statsModal');
    modal.style.display = 'none';
    document.body.style.overflow = 'auto';
};

// Verificar si el usuario es admin (mediante parámetro en URL)
function checkAdminAccess() {
    const urlParams = new URLSearchParams(window.location.search);
    const adminKey = urlParams.get('admin');

    // Clave secreta para acceder a estadísticas
    const SECRET_KEY = 'admin2024';

    if (adminKey === SECRET_KEY) {
        const statsBtn = document.querySelector('.stats-btn');
        if (statsBtn) {
            statsBtn.classList.add('visible');
        }
        console.log('Modo admin activado - Estadísticas disponibles');
    }
}

// Acceso mediante combinación de teclas (Ctrl+Shift+S)
let keySequence = [];
const SECRET_SEQUENCE = ['Control', 'Shift', 'KeyS'];

document.addEventListener('keydown', function(event) {
    keySequence.push(event.code);

    // Mantener solo los últimos 3 eventos
    if (keySequence.length > 3) {
        keySequence.shift();
    }

    // Verificar si la secuencia coincide
    if (keySequence.length === 3) {
        const matches = keySequence.every((key, index) => key === SECRET_SEQUENCE[index]);
        if (matches) {
            const statsBtn = document.querySelector('.stats-btn');
            if (statsBtn) {
                statsBtn.classList.toggle('visible');
                console.log('Botón de estadísticas:', statsBtn.classList.contains('visible') ? 'visible' : 'oculto');
            }
            keySequence = [];
        }
    }
});

// Config de tienda: nombre, logo y colores por categoria (tienda.json)
let tiendaConfig = { nombre: 'Dorado Store', logo: '', categorias: {} };

async function cargarConfig() {
    try {
        const r = await fetch('tienda.json');
        if (r.ok) {
            const data = await r.json();
            tiendaConfig = Object.assign(tiendaConfig, data);
        }
    } catch (e) {}
    aplicarConfig();
}

function aplicarConfig() {
    if (tiendaConfig.nombre) {
        const el = document.getElementById('brandName');
        if (el) el.textContent = tiendaConfig.nombre;
        document.title = tiendaConfig.nombre + ' — Catálogo';
    }
    if (tiendaConfig.logo) {
        const img = document.getElementById('brandLogo');
        if (img) {
            img.src = tiendaConfig.logo;
            img.style.display = 'inline-block';
            img.onerror = () => { img.style.display = 'none'; };
        }
    }
}

// Devuelve style inline si la categoria tiene color configurado
function categoriaColorStyle(category) {
    if (!category || !tiendaConfig.categorias) return '';
    const cats = tiendaConfig.categorias;
    let c = cats[category];
    if (!c) {
        const key = Object.keys(cats).find(k =>
            k.toLowerCase() === String(category).trim().toLowerCase());
        if (key) c = cats[key];
    }
    return c ? ` style="background:${c}"` : '';
}

// Banners del hero (banners.json: [{"src":"imagen.jpg","link":"https://...","alt":"..."}])
let banners = [];
let bannerTimer = null;
let bannerIdx = 0;

async function cargarBanners() {
    try {
        const r = await fetch('banners.json');
        if (r.ok) banners = await r.json();
    } catch (e) { banners = []; }
    renderBanners();
}

function renderBanners() {
    const hero = document.getElementById('heroBanner');
    if (!hero || !Array.isArray(banners) || banners.length === 0) return;

     const isMobile = window.matchMedia('(max-width: 768px)').matches;

    hero.innerHTML = banners.map((b, i) => {
        const originalSrc = b.src || b.imagen || '';
        // Si es móvil Y existe srcMobile con texto, usa srcMobile; si no, usa originalSrc
        const imgSrc = (isMobile && b.srcMobile) ? b.srcMobile : originalSrc;

        return `
            <img 
                src="${imgSrc}" 
                alt="${b.alt || ''}" 
                class="${i === 0 ? 'active' : ''}"
                onerror="this.onerror=null; this.src='${originalSrc}';"
            >
            ${b.link ? `<a href="${b.link}" target="_blank" rel="noopener"></a>` : ''}
            ${b.categoria ? `<a href="#" class="banner-cat" data-cat="${b.categoria}"></a>` : ''}
        `;
    }).join('');

    // Banners que filtran categoría sin recargar la página
    hero.querySelectorAll('a.banner-cat').forEach(a => {
        a.addEventListener('click', (e) => {
            e.preventDefault();
            if (window.selectCategory) window.selectCategory(a.dataset.cat);
        });
    });

    if (banners.length > 1) {
        const imgs = hero.querySelectorAll('img');
        bannerTimer = setInterval(() => {
            bannerIdx = (bannerIdx + 1) % banners.length;
            imgs.forEach((img, i) => img.classList.toggle('active', i === bannerIdx));
        }, 5000);
    }
}

// Inicializar
async function inicializar() {
    await cargarConfig();
    cargarBanners();
    loadSellerStats();
    loadCart();
    updateCartCount();
    await cargarVendedores();
    detectSellerInfo();
    // Si la URL no trae vendedor, restaurar el último seleccionado
    if (!sellerInfo.id) {
        try {
            const sid = localStorage.getItem('tiendaSeller');
            if (sid) {
                if (sid === 'default' && vendedoresData.default) {
                    sellerInfo = { id: 'default', name: vendedoresData.default.nombre, phone: vendedoresData.default.telefono };
                } else {
                    const v = (vendedoresData.vendedores || []).find(x => x.id === sid);
                    if (v) sellerInfo = { id: v.id, name: v.nombre, phone: v.telefono, email: v.email, ciudad: v.ciudad };
                }
            }
        } catch (e) {}
    }
    cargarDatos();
    checkAdminAccess();
}

inicializar();
// Bloquear botón "atrás" en móviles: cierra el modal abierto y evita salir de la tienda
(function() {
    const isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 768;
    if (!isMobile || !window.history.pushState) return;
    history.pushState(null, '', location.href);
    window.addEventListener('popstate', function() {
        ['productModal', 'cartModal', 'statsModal'].forEach(function(id) {
            const m = document.getElementById(id);
            if (m && m.style.display === 'block') m.style.display = 'none';
        });
        document.body.style.overflow = 'auto';
        history.pushState(null, '', location.href);
    });
})();
