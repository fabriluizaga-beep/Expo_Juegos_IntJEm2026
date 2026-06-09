// Configuración de Supabase con persistencia de sesión activada
const SUPABASE_URL = 'https://qjzqukdrhtjvnjfunxuc.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_fBHw6VufI8GhXgHv2FuZ4w_3q1WpdRe';

const _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true
  }
});

// VARIABLES GLOBALES
let usuarioActual = null; // <-- CORREGIDO: Declaración de variable global vital

// Inicializar Chart.js
const ctx = document.getElementById('chart-votos').getContext('2d');
let chartVotos = new Chart(ctx, {
    type: 'bar',
    data: {
        labels: ['Juego Alfa', 'Juego Beta', 'Juego Gamma', 'Juego Delta'],
        datasets: [{
            label: 'Cantidad de Votos',
            data: [0, 0, 0, 0],
            backgroundColor: ['rgba(56, 189, 248, 0.6)', 'rgba(129, 140, 248, 0.6)', 'rgba(232, 121, 249, 0.6)', 'rgba(52, 211, 153, 0.6)'],
            borderColor: ['#38bdf8', '#818cf8', '#e879f9', '#34d399'],
            borderWidth: 2, 
            borderRadius: 6
        }]
    },
    options: { 
        responsive: true, 
        maintainAspectRatio: false, 
        plugins: { legend: { display: false } } 
    }
});

// --- CONTROL DE AUTENTICACIÓN ---

// Verificar si hay una sesión activa al cargar la página o al regresar del enlace
_supabase.auth.onAuthStateChange((event, session) => {
    const seccionAuth = document.getElementById('seccion-auth');
    const cardFormulario = document.getElementById('card-formulario');
    const usuarioActivoText = document.getElementById('usuario-activo');

    if (session) {
        usuarioActual = session.user;
        seccionAuth.style.display = 'none';
        cardFormulario.style.display = 'block';
        usuarioActivoText.innerText = `Conectado como: ${usuarioActual.email}`;
    } else {
        usuarioActual = null;
        seccionAuth.style.display = 'block';
        cardFormulario.style.display = 'none';
    }
});

// Enviar enlace mágico de acceso por correo
document.getElementById('btn-login').addEventListener('click', async () => {
    const email = document.getElementById('auth-correo').value.trim();
    
    if (!email.toLowerCase().endsWith('@intjem.edu.bo')) {
        alert("Error: Solo se permiten correos institucionales con el dominio @intjem.edu.bo");
        return;
    }

    const btn = document.getElementById('btn-login');
    btn.disabled = true;
    btn.innerText = "Enviando enlace...";

    const { error } = await _supabase.auth.signInWithOtp({
        email: email,
        options: {
            emailRedirectTo: window.location.origin + window.location.pathname
        }
    });

    if (error) {
        alert("Error: " + error.message);
        btn.disabled = false;
        btn.innerText = "Enviar enlace de acceso";
    } else {
        alert("¡Revisa tu correo institucional! Te hemos enviado un enlace mágico para ingresar.");
        btn.innerText = "Enlace enviado de forma exitosa";
    }
});

// Cerrar Sesión
document.getElementById('btn-logout').addEventListener('click', async () => {
    await _supabase.auth.signOut();
    window.location.reload();
});


// --- LÓGICA DE DATOS Y ENVÍO ---

async function cargarDatosIniciales() {
    try {
        const { data, error } = await _supabase
            .from('resenas_juegos')
            .select('juego, voto, comentario')
            .order('creado_en', { ascending: false });

        if (error) throw error;
        procesarVotosYGrafico(data);
        renderizarResenas(data);
    } catch (err) { 
        console.error("Error cargando datos:", err.message); 
    }
}

function procesarVotosYGrafico(resenas) {
    const conteo = { 'Juego Alfa': 0, 'Juego Beta': 0, 'Juego Gamma': 0, 'Juego Delta': 0 };
    
    resenas.forEach(r => { 
        if (conteo[r.juego] !== undefined) {
            conteo[r.juego]++; 
        }
    });
    
    chartVotos.data.datasets[0].data = [
        conteo['Juego Alfa'], 
        conteo['Juego Beta'], 
        conteo['Juego Gamma'], 
        conteo['Juego Delta']
    ];
    chartVotos.update();
}

function renderizarResenas(resenas) {
    const contenedor = document.getElementById('contenedor-resenas');
    if (!resenas || resenas.length === 0) {
        contenedor.innerHTML = `<p style="color: #94a3b8; text-align: center;">Aún no hay reseñas.</p>`;
        return;
    }
    contenedor.innerHTML = resenas.map(r => `
        <div class="review-item">
            <div class="review-header">
                <span class="game-name">${escapeHTML(r.juego)}</span>
                <span class="stars">${'⭐'.repeat(r.voto)}</span>
            </div>
            <div class="comment">"${escapeHTML(r.comentario)}"</div>
        </div>
    `).join('');
}

function escapeHTML(str) {
    if (!str) return '';
    return str.replace(/[&<>'"]/g, tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag));
}

// Escucha en tiempo real activa para inserciones de datos
_supabase.channel('cambios-en-vivo')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'resenas_juegos' }, () => { 
        cargarDatosIniciales(); // <-- CORREGIDO: Renderiza el muro Y actualiza las barras del gráfico en vivo
    })
    .subscribe();

// Guardar voto verificado
document.getElementById('form-voto').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!usuarioActual) { 
        alert("Debes iniciar sesión primero"); 
        return; 
    }

    const btn = document.getElementById('btn-enviar');
    const alertBox = document.getElementById('alert-box');
    
    const juego = document.getElementById('juego').value;
    const voto = parseInt(document.getElementById('voto').value);
    const comentario = document.getElementById('comentario').value;

    btn.disabled = true;

    const { error } = await _supabase
        .from('resenas_juegos')
        .insert([{ juego, voto, comentario, user_id: usuarioActual.id }]); 

    if (error) {
        if (error.code === '23505') {
            alert("⚠️ Ya registraste un voto para este videojuego. ¡Solo se permite un voto por juego!");
        } else {
            alert("Error al procesar: " + error.message);
        }
        btn.disabled = false;
    } else {
        alertBox.innerText = "¡Tu veredicto ha sido guardado exitosamente!";
        alertBox.style.display = "block";
        alertBox.className = "alert alert-success";
        document.getElementById('form-voto').reset();
        
        setTimeout(() => { 
            alertBox.style.display = 'none'; 
        }, 4000);
        
        btn.disabled = false;
    }
});

// Carga inicial al abrir la web
cargarDatosIniciales();