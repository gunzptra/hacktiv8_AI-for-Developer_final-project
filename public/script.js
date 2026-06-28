/**
 * Kontroler Obrolan Frontend
 * Mengatur status percakapan, interaksi API, pembaruan DOM,
 * serta pemformatan tata letak & Markdown untuk kemudahan membaca.
 */

// Inisialisasi elemen DOM berdasarkan referensi kode terbaru Anda
const form = document.getElementById('chat-form');
const input = document.getElementById('user-input');
const chatBox = document.getElementById('chat-box');

// Menyimpan riwayat percakapan lengkap untuk dikirim ke API pada setiap permintaan
const conversationHistory = [];

// Menambahkan gaya CSS dinamis agar elemen Markdown di dalam balon chat terformat dengan indah
if (!document.getElementById('chat-custom-styles')) {
  const style = document.createElement('style');
  style.id = 'chat-custom-styles';
  style.textContent = `
    .message-bubble h1, .message-bubble h2, .message-bubble h3 {
      color: inherit;
      margin-top: 8px;
      margin-bottom: 4px;
      font-weight: bold;
    }
    .message-bubble p {
      margin: 4px 0;
    }
    .message-bubble ul, .message-bubble ol {
      margin: 4px 0;
      padding-left: 20px;
      color: inherit;
    }
    .message-bubble li {
      color: inherit;
      margin-bottom: 2px;
    }
    .message-bubble code {
      background-color: rgba(255, 255, 255, 0.25);
      color: inherit;
      padding: 2px 5px;
      border-radius: 4px;
      font-family: monospace;
      font-size: 0.9em;
    }
    .message-bubble pre {
      background-color: rgba(0, 0, 0, 0.2);
      padding: 10px;
      border-radius: 6px;
      overflow-x: auto;
      margin: 8px 0;
    }
    .message-bubble pre code {
      background-color: transparent;
      padding: 0;
    }
  `;
  document.head.appendChild(style);
}

// Menangani pengiriman formulir obrolan
form.addEventListener('submit', async (e) => {
  e.preventDefault();

  const userMessage = input.value.trim();
  if (!userMessage) return;

  // 1. Nonaktifkan input & tombol kirim agar tidak terjadi pengiriman ganda
  setFormDisabled(true);

  // 2. Tampilkan pesan pengguna di layar & simpan ke riwayat percakapan
  appendMessage('user', userMessage);
  conversationHistory.push({ role: 'user', text: userMessage });

  // Kosongkan kolom input
  input.value = '';

  // 3. Tampilkan pesan penampung sementara "Sedang berpikir..." untuk bot
  const thinkingTextSpan = appendMessage('bot', 'Sedang berpikir...', true);

  try {
    // 4. Kirim riwayat percakapan lengkap ke backend
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ conversation: conversationHistory }),
    });

    if (!response.ok) {
      throw new Error(`Server merespon dengan status: ${response.status}`);
    }

    const data = await response.json();

    // Verifikasi data hasil balasan dari backend
    if (data && typeof data.result === 'string') {
      const botResponse = data.result;

      // 5. Ganti teks "Sedang berpikir..." dengan respon asli dari Gemini AI
      updateMessageText(thinkingTextSpan, botResponse, false);

      // Simpan balasan bot ke riwayat percakapan (role 'model' sesuai spesifikasi API)
      conversationHistory.push({ role: 'model', text: botResponse });
    } else {
      throw new Error('Struktur respon yang didapatkan tidak valid.');
    }

  } catch (error) {
    console.error('Terjadi kesalahan saat memuat obrolan:', error);
    
    // 6. Ganti teks "Sedang berpikir..." dengan informasi kegagalan sistem
    updateMessageText(
      thinkingTextSpan, 
      'Gagal mendapatkan respon dari server.', 
      true
    );
  } finally {
    // 7. Aktifkan kembali input formulir dan fokuskan kursor ke area ketik
    setFormDisabled(false);
    input.focus();
  }
});

/**
 * Mengamankan input teks dari serangan XSS dengan mengubah karakter HTML khusus.
 * @param {string} str - Teks mentah.
 * @returns {string} Teks yang aman dirender ke DOM.
 */
function escapeHTML(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Memformat format teks inline seperti Bold, Italic, dan Inline Code.
 * @param {string} text - Teks baris tunggal yang sudah aman.
 * @returns {string} HTML terformat untuk elemen inline.
 */
function inlineFormatting(text) {
  // 1. Kode baris (Inline Code): `code`
  text = text.replace(/`([^`]+)`/g, '<code>$1</code>');
  // 2. Cetak tebal (Bold): **teks**
  text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  // 3. Cetak miring (Italic): *teks* atau _teks_
  text = text.replace(/\*(.*?)\*/g, '<em>$1</em>');
  text = text.replace(/_(.*?)_/g, '<em>$1</em>');
  
  return text;
}

/**
 * Memformat pesan multi-baris agar mendukung Markdown secara aman.
 * @param {string} text - Teks mentah dari AI atau pengguna.
 * @returns {string} Struktur HTML lengkap yang siap dirender.
 */
function formatMessage(text) {
  const lines = text.split('\n');
  let inList = false;
  let inOrderedList = false;
  let inCodeBlock = false;
  let htmlLines = [];

  for (let line of lines) {
    // Selalu amankan teks mentah dari XSS terlebih dahulu per baris
    let safeLine = escapeHTML(line);

    // 1. Deteksi Blok Kode (Code Block): ```
    if (safeLine.trim().startsWith('```')) {
      if (inCodeBlock) {
        inCodeBlock = false;
        htmlLines.push('</code></pre>');
      } else {
        inCodeBlock = true;
        const lang = safeLine.slice(3).trim();
        htmlLines.push(`<pre><code class="language-${lang || 'plaintext'}">`);
      }
      continue;
    }

    // Jika sedang berada di dalam blok kode, abaikan pemrosesan markdown lainnya
    if (inCodeBlock) {
      htmlLines.push(safeLine);
      continue;
    }

    // Tutup penampung list jika baris baru tidak lagi diawali indikator list
    if (inList && !safeLine.trim().startsWith('- ') && !safeLine.trim().startsWith('* ')) {
      htmlLines.push('</ul>');
      inList = false;
    }
    if (inOrderedList && !/^\d+\.\s/.test(safeLine.trim())) {
      htmlLines.push('</ol>');
      inOrderedList = false;
    }

    // 2. Deteksi Judul (Headers): #, ##, ###
    if (safeLine.startsWith('### ')) {
      htmlLines.push(`<h3>${inlineFormatting(safeLine.slice(4))}</h3>`);
    } else if (safeLine.startsWith('## ')) {
      htmlLines.push(`<h2>${inlineFormatting(safeLine.slice(3))}</h2>`);
    } else if (safeLine.startsWith('# ')) {
      htmlLines.push(`<h1>${inlineFormatting(safeLine.slice(2))}</h1>`);
    }
    // 3. Deteksi Daftar Berpoin (Unordered List): - atau *
    else if (safeLine.trim().startsWith('- ') || safeLine.trim().startsWith('* ')) {
      if (!inList) {
        htmlLines.push('<ul>');
        inList = true;
      }
      const itemContent = safeLine.trim().slice(2);
      htmlLines.push(`<li>${inlineFormatting(itemContent)}</li>`);
    }
    // 4. Deteksi Daftar Bernomor (Ordered List): 1. , 2.
    else if (/^\d+\.\s/.test(safeLine.trim())) {
      if (!inOrderedList) {
        htmlLines.push('<ol>');
        inOrderedList = true;
      }
      
      // Ambil angka dari awal baris (misal: "5" dari "5. Sajikan:")
      const match = safeLine.trim().match(/^(\d+)\.\s/);
      const listValue = match ? match[1] : '1';
      
      // Bersihkan indikator angka di awal teks baris agar tidak duplikat
      const itemContent = safeLine.trim().replace(/^\d+\.\s/, '');
      
      // Gunakan atribut 'value' agar browser merender urutan nomor yang konsisten dan akurat
      htmlLines.push(`<li value="${listValue}">${inlineFormatting(itemContent)}</li>`);
    }
    // 5. Baris Kosong
    else if (safeLine.trim() === '') {
      htmlLines.push('<br>');
    }
    // 6. Paragraf atau baris teks biasa
    else {
      htmlLines.push(`<p>${inlineFormatting(safeLine)}</p>`);
    }
  }

  // Tutup tag pembuka yang tersisa jika pesan selesai di tengah proses
  if (inList) htmlLines.push('</ul>');
  if (inOrderedList) htmlLines.push('</ol>');
  if (inCodeBlock) htmlLines.push('</code></pre>');

  return htmlLines.join('\n');
}

/**
 * Menambahkan pesan baru ke dalam chat box secara dinamis dengan struktur layout atas-bawah.
 * @param {('user'|'bot')} sender - Pengirim pesan.
 * @param {string} text - Isi teks pesan.
 * @param {boolean} [isPending=false] - Status pesan jika masih memuat data.
 * @returns {HTMLElement} Element span teks di dalam gelembung pesan untuk pembaruan berikutnya.
 */
function appendMessage(sender, text, isPending = false) {
  // 1. Membuat wrapper utama untuk tata letak baris pesan (atas-bawah/kiri-kanan)
  const messageRow = document.createElement('div');
  messageRow.classList.add('message-row', `${sender}-row`);
  if (isPending) {
    messageRow.classList.add('pending');
  }

  // Menyelaraskan posisi Flexbox secara instan: User di kiri, Bot/Agent di kanan
  messageRow.style.display = 'flex';
  messageRow.style.flexDirection = 'column';
  messageRow.style.width = '100%';
  messageRow.style.marginBottom = '15px';

  if (sender === 'user') {
    messageRow.style.alignItems = 'flex-start'; // Sisi Kiri
  } else {
    messageRow.style.alignItems = 'flex-end';   // Sisi Kanan
  }

  // 2. Membuat info identitas pengirim (diletakkan di bagian atas balon)
  const metaDiv = document.createElement('div');
  metaDiv.classList.add('message-meta');
  metaDiv.textContent = sender === 'user' ? 'Kamu' : 'ChefAssistant';
  metaDiv.style.fontSize = '12px';
  metaDiv.style.marginBottom = '4px';
  metaDiv.style.color = '#888';

  // 3. Membuat gelembung chat (chat bubble)
  const bubbleDiv = document.createElement('div');
  bubbleDiv.classList.add('message-bubble');
  bubbleDiv.style.maxWidth = '75%';
  bubbleDiv.style.padding = '12px 16px';
  bubbleDiv.style.textAlign = 'left'; // Isi teks di dalam balon tetap rata kiri agar rapi membaca list
  bubbleDiv.style.boxShadow = '0 1px 2px rgba(0, 0, 0, 0.15)';
  bubbleDiv.style.fontFamily = 'sans-serif';
  bubbleDiv.style.lineHeight = '1.5';

  // Menerapkan warna balon chat yang spesifik dengan lengkungan sudut modern (bubble tail effect)
  if (sender === 'user') {
    bubbleDiv.style.backgroundColor = '#007bff'; // Warna Biru (User)
    bubbleDiv.style.color = '#ffffff';            // Teks Putih agar kontras
    bubbleDiv.style.borderRadius = '14px 14px 14px 3px';
  } else {
    bubbleDiv.style.backgroundColor = '#28a745'; // Warna Hijau (AI)
    bubbleDiv.style.color = '#ffffff';            // Teks Putih agar kontras
    bubbleDiv.style.borderRadius = '14px 14px 3px 14px';
  }

  // 4. Membuat wadah teks pesan yang mendukung Markdown aman
  const textSpan = document.createElement('span');
  textSpan.classList.add('message-text');
  textSpan.innerHTML = formatMessage(text);

  bubbleDiv.appendChild(textSpan);
  messageRow.appendChild(metaDiv);
  messageRow.appendChild(bubbleDiv);
  
  chatBox.appendChild(messageRow);
  scrollToBottom();

  return textSpan;
}

/**
 * Memperbarui teks pesan penampung (placeholder) yang sudah ada sebelumnya di DOM.
 * @param {HTMLElement} element - Elemen penampung teks pesan yang akan diubah nilainya.
 * @param {string} newText - Teks baru pengganti.
 * @param {boolean} [isError=false] - Status jika pesan berakhir dengan error.
 */
function updateMessageText(element, newText, isError = false) {
  element.innerHTML = formatMessage(newText);
  
  const parentContainer = element.closest('.message-row');
  if (parentContainer) {
    parentContainer.classList.remove('pending');
    if (isError) {
      parentContainer.classList.add('error-message');
      
      // Jika terjadi error, ubah warna gelembung menjadi merah untuk informasi visual yang jelas
      const bubble = parentContainer.querySelector('.message-bubble');
      if (bubble) {
        bubble.style.backgroundColor = '#dc3545'; // Merah
        bubble.style.color = '#ffffff';
      }
    }
  }
  
  scrollToBottom();
}

/**
 * Menonaktifkan atau mengaktifkan kembali formulir input untuk mencegah spam pengiriman.
 * @param {boolean} disabled - True jika ingin menonaktifkan.
 */
function setFormDisabled(disabled) {
  input.disabled = disabled;
  const submitButton = form.querySelector('button[type="submit"]');
  if (submitButton) {
    submitButton.disabled = disabled;
  }
}

/**
 * Menggulir tampilan kotak obrolan secara otomatis ke bagian terbawah.
 */
function scrollToBottom() {
  chatBox.scrollTop = chatBox.scrollHeight;
}