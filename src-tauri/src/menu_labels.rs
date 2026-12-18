pub const LANGUAGES: [&str; 15] = [
    "en", "fr", "es", "de", "it", "pt", "ja", "ko", "zh", "nl", "pl", "tr", "ru", "ar", "sv",
];

pub fn index(language: &str) -> usize {
    LANGUAGES
        .iter()
        .position(|&code| code == language)
        .unwrap_or(0)
}

#[rustfmt::skip]
pub const ABOUT: [&str; LANGUAGES.len()] = [
    "About {}", "À propos de {}", "Acerca de {}", "Über {}", "Informazioni su {}", "Sobre {}", "{}について", "{} 정보", "关于{}", "Over {}", "{} — informacje", "{} Hakkında", "О программе {}", "حول {}", "Om {}",
];
#[rustfmt::skip]
pub const SETTINGS: [&str; LANGUAGES.len()] = [
    "Settings & Updates…", "Réglages et mises à jour…", "Ajustes y actualizaciones…", "Einstellungen und Updates…", "Impostazioni e aggiornamenti…", "Configurações e atualizações…", "設定とアップデート…", "설정 및 업데이트…", "设置与更新…", "Instellingen en updates…", "Ustawienia i aktualizacje…", "Ayarlar ve güncellemeler…", "Настройки и обновления…", "الإعدادات والتحديثات…", "Inställningar och uppdateringar…",
];
#[rustfmt::skip]
pub const KAONA_ID: [&str; LANGUAGES.len()] = [
    "Kaona ID Account…", "Compte Kaona ID…", "Cuenta Kaona ID…", "Kaona ID-Konto…", "Account Kaona ID…", "Conta Kaona ID…", "Kaona ID アカウント…", "Kaona ID 계정…", "Kaona ID 账户…", "Kaona ID-account…", "Konto Kaona ID…", "Kaona ID hesabı…", "Аккаунт Kaona ID…", "حساب Kaona ID…", "Kaona ID-konto…",
];
#[rustfmt::skip]
pub const IMMICH_BRIDGE: [&str; LANGUAGES.len()] = [
    "Immich × Nextcloud Bridge…", "Pont Mobile Immich × Nextcloud…", "Puente Immich × Nextcloud…", "Immich × Nextcloud-Brücke…", "Ponte Immich × Nextcloud…", "Ponte Immich × Nextcloud…", "Immich × Nextcloud 連携…", "Immich × Nextcloud 연결…", "Immich × Nextcloud 桥接…", "Immich × Nextcloud-brug…", "Most Immich × Nextcloud…", "Immich × Nextcloud köprüsü…", "Мост Immich × Nextcloud…", "جسر Immich × Nextcloud…", "Immich × Nextcloud-brygga…",
];
#[rustfmt::skip]
pub const SERVICES: [&str; LANGUAGES.len()] = [
    "Services", "Services", "Servicios", "Dienste", "Servizi", "Serviços", "サービス", "서비스", "服务", "Voorzieningen", "Usługi", "Servisler", "Службы", "الخدمات", "Tjänster",
];
#[rustfmt::skip]
pub const HIDE: [&str; LANGUAGES.len()] = [
    "Hide {}", "Masquer {}", "Ocultar {}", "{} ausblenden", "Nascondi {}", "Ocultar {}", "{}を隠す", "{} 가리기", "隐藏{}", "Verberg {}", "Ukryj {}", "{} uygulamasını gizle", "Скрыть {}", "إخفاء {}", "Göm {}",
];
#[rustfmt::skip]
pub const HIDE_OTHERS: [&str; LANGUAGES.len()] = [
    "Hide Others", "Masquer les autres", "Ocultar otras", "Andere ausblenden", "Nascondi altre", "Ocultar outros", "ほかを隠す", "기타 가리기", "隐藏其他", "Verberg andere", "Ukryj pozostałe", "Diğerlerini gizle", "Скрыть остальные", "إخفاء البقية", "Göm övriga",
];
#[rustfmt::skip]
pub const SHOW_ALL: [&str; LANGUAGES.len()] = [
    "Show All", "Tout afficher", "Mostrar todo", "Alle einblenden", "Mostra tutto", "Mostrar tudo", "すべてを表示", "모두 보기", "全部显示", "Toon alles", "Pokaż wszystko", "Tümünü göster", "Показать все", "إظهار الكل", "Visa alla",
];
#[rustfmt::skip]
pub const QUIT: [&str; LANGUAGES.len()] = [
    "Quit {}", "Quitter {}", "Salir de {}", "{} beenden", "Esci da {}", "Sair de {}", "{}を終了", "{} 종료", "退出{}", "Stop {}", "Zakończ {}", "{} uygulamasından çık", "Завершить {}", "إنهاء {}", "Avsluta {}",
];
#[rustfmt::skip]
pub const FILE: [&str; LANGUAGES.len()] = [
    "File", "Fichier", "Archivo", "Ablage", "File", "Arquivo", "ファイル", "파일", "文件", "Archief", "Plik", "Dosya", "Файл", "ملف", "Arkiv",
];
#[rustfmt::skip]
pub const NEW_DOCUMENT: [&str; LANGUAGES.len()] = [
    "New Studio Document…", "Nouveau document Atelier…", "Nuevo documento de estudio…", "Neues Studio-Dokument…", "Nuovo documento Studio…", "Novo documento do estúdio…", "スタジオの新規書類…", "새 스튜디오 문서…", "新建工作室文档…", "Nieuw studiodocument…", "Nowy dokument studia…", "Yeni stüdyo belgesi…", "Новый документ студии…", "مستند استوديو جديد…", "Nytt studiodokument…",
];
#[rustfmt::skip]
pub const OPEN_PSD: [&str; LANGUAGES.len()] = [
    "Open in Studio (.PSD, .ORA, .XCF)…", "Ouvrir dans l'Atelier (.PSD, .ORA, .XCF)…", "Abrir en el estudio (.PSD, .ORA, .XCF)…", "Im Studio öffnen (.PSD, .ORA, .XCF)…", "Apri in Studio (.PSD, .ORA, .XCF)…", "Abrir no estúdio (.PSD, .ORA, .XCF)…", "スタジオで開く (.PSD, .ORA, .XCF)…", "스튜디오에서 열기 (.PSD, .ORA, .XCF)…", "在工作室中打开 (.PSD, .ORA, .XCF)…", "Open in studio (.PSD, .ORA, .XCF)…", "Otwórz w studiu (.PSD, .ORA, .XCF)…", "Stüdyoda aç (.PSD, .ORA, .XCF)…", "Открыть в студии (.PSD, .ORA, .XCF)…", "فتح في الاستوديو (.PSD, .ORA, .XCF)…", "Öppna i studion (.PSD, .ORA, .XCF)…",
];
#[rustfmt::skip]
pub const IMPORT_REVIEW: [&str; LANGUAGES.len()] = [
    "Import Photos & SD Cards (DCIM)…", "Importer des photos & Cartes SD (DCIM)…", "Importar fotos y tarjetas SD (DCIM)…", "Fotos und SD-Karten importieren (DCIM)…", "Importa foto e schede SD (DCIM)…", "Importar fotos e cartões SD (DCIM)…", "写真とSDカードを読み込む (DCIM)…", "사진 및 SD 카드 가져오기 (DCIM)…", "导入照片与 SD 卡 (DCIM)…", "Importeer foto’s en SD-kaarten (DCIM)…", "Importuj zdjęcia i karty SD (DCIM)…", "Fotoğraf ve SD kart içe aktar (DCIM)…", "Импорт фото и SD-карт (DCIM)…", "استيراد الصور وبطاقات SD (DCIM)…", "Importera bilder och SD-kort (DCIM)…",
];
#[rustfmt::skip]
pub const IMPORT_FOLDER: [&str; LANGUAGES.len()] = [
    "Import Folder…", "Importer un dossier…", "Importar carpeta…", "Ordner importieren…", "Importa cartella…", "Importar pasta…", "フォルダーを読み込む…", "폴더 가져오기…", "导入文件夹…", "Importeer map…", "Importuj folder…", "Klasörü içe aktar…", "Импорт папки…", "استيراد مجلد…", "Importera mapp…",
];
#[rustfmt::skip]
pub const SAVE_INPLACE: [&str; LANGUAGES.len()] = [
    "Save", "Enregistrer", "Guardar", "Sichern", "Salva", "Salvar", "保存", "저장", "保存", "Bewaar", "Zachowaj", "Kaydet", "Сохранить", "حفظ", "Spara",
];
#[rustfmt::skip]
pub const SAVE_AS: [&str; LANGUAGES.len()] = [
    "Save As…", "Enregistrer sous…", "Guardar como…", "Sichern unter…", "Salva con nome…", "Salvar como…", "別名で保存…", "다른 이름으로 저장…", "另存为…", "Bewaar als…", "Zachowaj jako…", "Farklı kaydet…", "Сохранить как…", "حفظ باسم…", "Spara som…",
];
#[rustfmt::skip]
pub const EXPORT_PHOTO: [&str; LANGUAGES.len()] = [
    "Export…", "Exporter…", "Exportar…", "Exportieren…", "Esporta…", "Exportar…", "書き出し…", "내보내기…", "导出…", "Exporteer…", "Eksportuj…", "Dışa aktar…", "Экспорт…", "تصدير…", "Exportera…",
];
#[rustfmt::skip]
pub const MODULE_PRINT: [&str; LANGUAGES.len()] = [
    "Print & Contact Sheets…", "Imprimer & Planches Contact…", "Imprimir y hojas de contacto…", "Drucken und Kontaktabzüge…", "Stampa e provini…", "Impressão e folhas de contato…", "プリントとコンタクトシート…", "인쇄 및 밀착 인화…", "打印与联系表…", "Afdrukken en contactbladen…", "Drukuj i utwórz stykówki…", "Yazdır ve kontak baskı…", "Печать и контактные листы…", "الطباعة وأوراق المعاينة…", "Skriv ut och skapa kontaktkartor…",
];
#[rustfmt::skip]
pub const EDIT: [&str; LANGUAGES.len()] = [
    "Edit", "Édition", "Edición", "Bearbeiten", "Modifica", "Editar", "編集", "편집", "编辑", "Wijzig", "Edycja", "Düzen", "Правка", "تحرير", "Redigera",
];
#[rustfmt::skip]
pub const UNDO: [&str; LANGUAGES.len()] = [
    "Undo", "Annuler", "Deshacer", "Widerrufen", "Annulla", "Desfazer", "取り消す", "실행 취소", "撤销", "Herstel", "Cofnij", "Geri al", "Отменить", "تراجع", "Ångra",
];
#[rustfmt::skip]
pub const REDO: [&str; LANGUAGES.len()] = [
    "Redo", "Rétablir", "Rehacer", "Wiederholen", "Ripristina", "Refazer", "やり直す", "다시 실행", "重做", "Opnieuw", "Ponów", "Yinele", "Повторить", "إعادة", "Gör om",
];
#[rustfmt::skip]
pub const CUT: [&str; LANGUAGES.len()] = [
    "Cut", "Couper", "Cortar", "Ausschneiden", "Taglia", "Recortar", "カット", "오려두기", "剪切", "Knip", "Wytnij", "Kes", "Вырезать", "قص", "Klipp ut",
];
#[rustfmt::skip]
pub const COPY: [&str; LANGUAGES.len()] = [
    "Copy", "Copier", "Copiar", "Kopieren", "Copia", "Copiar", "コピー", "복사", "复制", "Kopieer", "Kopiuj", "Kopyala", "Скопировать", "نسخ", "Kopiera",
];
#[rustfmt::skip]
pub const PASTE: [&str; LANGUAGES.len()] = [
    "Paste", "Coller", "Pegar", "Einfügen", "Incolla", "Colar", "ペースト", "붙여넣기", "粘贴", "Plak", "Wklej", "Yapıştır", "Вставить", "لصق", "Klistra in",
];
#[rustfmt::skip]
pub const SELECT_ALL: [&str; LANGUAGES.len()] = [
    "Select All", "Tout sélectionner", "Seleccionar todo", "Alles auswählen", "Seleziona tutto", "Selecionar tudo", "すべてを選択", "모두 선택", "全选", "Selecteer alles", "Zaznacz wszystko", "Tümünü seç", "Выбрать всё", "تحديد الكل", "Markera allt",
];
#[rustfmt::skip]
pub const EDIT_FILL: [&str; LANGUAGES.len()] = [
    "Fill…", "Remplir…", "Rellenar…", "Fläche füllen…", "Riempi…", "Preencher…", "塗りつぶし…", "채우기…", "填充…", "Vul…", "Wypełnij…", "Doldur…", "Заливка…", "تعبئة…", "Fyll…",
];
#[rustfmt::skip]
pub const FREE_TRANSFORM: [&str; LANGUAGES.len()] = [
    "Free Transform", "Transformation libre", "Transformación libre", "Frei transformieren", "Trasformazione libera", "Transformação livre", "自由変形", "자유 변형", "自由变换", "Vrije transformatie", "Przekształcenie swobodne", "Serbest dönüştür", "Свободное трансформирование", "تحويل حر", "Omforma fritt",
];
#[rustfmt::skip]
pub const PIN_WARP: [&str; LANGUAGES.len()] = [
    "Pin Warp…", "Déformation par épingles…", "Deformación con puntos…", "Formgitter…", "Alterazione con perni…", "Deformação por pinos…", "ピン変形…", "핀 변형…", "图钉变形…", "Vervormen met pinnen…", "Wypaczenie pinezkami…", "Raptiye ile çarpıt…", "Деформация булавками…", "تشويه بالدبابيس…", "Förvräng med nålar…",
];
#[rustfmt::skip]
pub const VIRTUAL_COPY: [&str; LANGUAGES.len()] = [
    "Create Virtual Copy", "Créer une copie virtuelle", "Crear copia virtual", "Virtuelle Kopie erstellen", "Crea copia virtuale", "Criar cópia virtual", "仮想コピーを作成", "가상 사본 만들기", "创建虚拟副本", "Maak virtuele kopie", "Utwórz kopię wirtualną", "Sanal kopya oluştur", "Создать виртуальную копию", "إنشاء نسخة افتراضية", "Skapa virtuell kopia",
];
#[rustfmt::skip]
pub const COPY_SETTINGS: [&str; LANGUAGES.len()] = [
    "Copy Develop Settings", "Copier les paramètres de développement", "Copiar ajustes de revelado", "Entwicklungseinstellungen kopieren", "Copia impostazioni di sviluppo", "Copiar ajustes de revelação", "現像設定をコピー", "현상 설정 복사", "复制显影设置", "Kopieer ontwikkelinstellingen", "Kopiuj ustawienia wywoływania", "Geliştirme ayarlarını kopyala", "Скопировать настройки обработки", "نسخ إعدادات التحميض", "Kopiera framkallningsinställningar",
];
#[rustfmt::skip]
pub const PASTE_SETTINGS: [&str; LANGUAGES.len()] = [
    "Paste Develop Settings", "Coller les paramètres de développement", "Pegar ajustes de revelado", "Entwicklungseinstellungen einfügen", "Incolla impostazioni di sviluppo", "Colar ajustes de revelação", "現像設定をペースト", "현상 설정 붙여넣기", "粘贴显影设置", "Plak ontwikkelinstellingen", "Wklej ustawienia wywoływania", "Geliştirme ayarlarını yapıştır", "Вставить настройки обработки", "لصق إعدادات التحميض", "Klistra in framkallningsinställningar",
];
#[rustfmt::skip]
pub const IMAGE: [&str; LANGUAGES.len()] = [
    "Image", "Image", "Imagen", "Bild", "Immagine", "Imagem", "画像", "이미지", "图像", "Afbeelding", "Obraz", "Görüntü", "Изображение", "صورة", "Bild",
];
#[rustfmt::skip]
pub const IMAGE_SIZE: [&str; LANGUAGES.len()] = [
    "Image Size…", "Taille de l'image…", "Tamaño de imagen…", "Bildgröße…", "Dimensione immagine…", "Tamanho da imagem…", "画像サイズ…", "이미지 크기…", "图像大小…", "Afbeeldingsgrootte…", "Rozmiar obrazu…", "Görüntü boyutu…", "Размер изображения…", "حجم الصورة…", "Bildstorlek…",
];
#[rustfmt::skip]
pub const CANVAS_SIZE: [&str; LANGUAGES.len()] = [
    "Canvas Size…", "Taille de la zone de travail…", "Tamaño del lienzo…", "Arbeitsfläche…", "Dimensione quadro…", "Tamanho da tela…", "カンバスサイズ…", "캔버스 크기…", "画布大小…", "Canvasgrootte…", "Rozmiar obszaru roboczego…", "Tuval boyutu…", "Размер холста…", "حجم مساحة العمل…", "Storlek på arbetsyta…",
];
#[rustfmt::skip]
pub const IMAGE_TRIM: [&str; LANGUAGES.len()] = [
    "Trim…", "Rogner (Trim)…", "Recortar…", "Zuschneiden…", "Rifila…", "Aparar…", "トリミング…", "트리밍…", "裁切…", "Bijsnijden…", "Przytnij…", "Kırp…", "Тримминг…", "تشذيب…", "Beskär…",
];
#[rustfmt::skip]
pub const IMAGE_REVEAL_ALL: [&str; LANGUAGES.len()] = [
    "Reveal All", "Tout faire apparaître", "Mostrar todo", "Alles einblenden", "Mostra tutto", "Revelar tudo", "すべてを表示", "모두 표시", "显示全部", "Toon alles", "Pokaż wszystko", "Tümünü göster", "Показать всё", "إظهار الكل", "Visa allt",
];
#[rustfmt::skip]
pub const LAYER: [&str; LANGUAGES.len()] = [
    "Layer", "Calque", "Capa", "Ebene", "Livello", "Camada", "レイヤー", "레이어", "图层", "Laag", "Warstwa", "Katman", "Слой", "طبقة", "Lager",
];
#[rustfmt::skip]
pub const LAYER_NEW: [&str; LANGUAGES.len()] = [
    "New Layer", "Nouveau calque", "Nueva capa", "Neue Ebene", "Nuovo livello", "Nova camada", "新規レイヤー", "새 레이어", "新建图层", "Nieuwe laag", "Nowa warstwa", "Yeni katman", "Новый слой", "طبقة جديدة", "Nytt lager",
];
#[rustfmt::skip]
pub const LAYER_DUPLICATE: [&str; LANGUAGES.len()] = [
    "Duplicate Layer", "Dupliquer le calque", "Duplicar capa", "Ebene duplizieren", "Duplica livello", "Duplicar camada", "レイヤーを複製", "레이어 복제", "复制图层", "Dupliceer laag", "Powiel warstwę", "Katmanı çoğalt", "Дублировать слой", "تكرار الطبقة", "Duplicera lager",
];
#[rustfmt::skip]
pub const LAYER_GROUP: [&str; LANGUAGES.len()] = [
    "Group Layers", "Associer dans un groupe", "Agrupar capas", "Ebenen gruppieren", "Raggruppa livelli", "Agrupar camadas", "レイヤーをグループ化", "레이어 그룹화", "图层编组", "Groepeer lagen", "Grupuj warstwy", "Katmanları grupla", "Группировать слои", "تجميع الطبقات", "Gruppera lager",
];
#[rustfmt::skip]
pub const LAYER_CLIPPING: [&str; LANGUAGES.len()] = [
    "Clipping Mask", "Masque d'écrêtage", "Máscara de recorte", "Schnittmaske", "Maschera di ritaglio", "Máscara de corte", "クリッピングマスク", "클리핑 마스크", "剪贴蒙版", "Uitknipmasker", "Maska przycinająca", "Kırpma maskesi", "Обтравочная маска", "قناع قص", "Urklippsmask",
];
#[rustfmt::skip]
pub const LAYER_STAMP_VISIBLE: [&str; LANGUAGES.len()] = [
    "Stamp Visible", "Fusionner les visibles en copie", "Combinar visibles en copia", "Sichtbare auf neue Ebene reduzieren", "Copia livelli visibili uniti", "Mesclar visíveis em cópia", "表示レイヤーを結合してコピー", "보이는 레이어 병합 복사", "盖印可见图层", "Zichtbare lagen samenvoegen in kopie", "Scal widoczne na kopii", "Görünenleri kopyada birleştir", "Объединить видимые в копии", "دمج المرئي في نسخة", "Sammanfoga synliga till kopia",
];
#[rustfmt::skip]
pub const FILTER: [&str; LANGUAGES.len()] = [
    "Filter", "Filtre", "Filtro", "Filter", "Filtro", "Filtro", "フィルター", "필터", "滤镜", "Filter", "Filtr", "Filtre", "Фильтр", "مرشح", "Filter",
];
#[rustfmt::skip]
pub const FILTER_RAW: [&str; LANGUAGES.len()] = [
    "RAW Filter…", "Filtre RAW…", "Filtro RAW…", "RAW-Filter…", "Filtro RAW…", "Filtro RAW…", "RAW フィルター…", "RAW 필터…", "RAW 滤镜…", "RAW-filter…", "Filtr RAW…", "RAW filtresi…", "Фильтр RAW…", "مرشح RAW…", "RAW-filter…",
];
#[rustfmt::skip]
pub const FILTER_GALLERY: [&str; LANGUAGES.len()] = [
    "Filter Gallery…", "Galerie de filtres…", "Galería de filtros…", "Filtergalerie…", "Galleria filtri…", "Galeria de filtros…", "フィルターギャラリー…", "필터 갤러리…", "滤镜库…", "Filtergalerie…", "Galeria filtrów…", "Filtre galerisi…", "Галерея фильтров…", "معرض المرشحات…", "Filtergalleri…",
];
#[rustfmt::skip]
pub const BLUR_GALLERY: [&str; LANGUAGES.len()] = [
    "Blur Gallery…", "Galerie d'effets de flou…", "Galería de desenfoque…", "Weichzeichnergalerie…", "Galleria sfocatura…", "Galeria de desfoque…", "ぼかしギャラリー…", "흐림 갤러리…", "模糊画廊…", "Vervagingsgalerie…", "Galeria rozmyć…", "Bulanıklaştırma galerisi…", "Галерея размытия…", "معرض التمويه…", "Oskärpegalleri…",
];
#[rustfmt::skip]
pub const FLUIDITY: [&str; LANGUAGES.len()] = [
    "Fluidity…", "Fluidité…", "Licuar…", "Verflüssigen…", "Fluidifica…", "Dissolver…", "ゆがみ…", "픽셀 유동화…", "液化…", "Uitvloeien…", "Skraplanie…", "Sıvılaştır…", "Пластика…", "تسييل…", "Gör flytande…",
];
#[rustfmt::skip]
pub const VIEW: [&str; LANGUAGES.len()] = [
    "View", "Affichage", "Vista", "Darstellung", "Vista", "Visualizar", "表示", "보기", "显示", "Weergave", "Widok", "Görüntüle", "Вид", "عرض", "Visa",
];
#[rustfmt::skip]
pub const MODULE_LIBRARY: [&str; LANGUAGES.len()] = [
    "Library (G)", "Bibliothèque (Grille)", "Biblioteca (G)", "Bibliothek (G)", "Libreria (G)", "Biblioteca (G)", "ライブラリ (G)", "라이브러리 (G)", "图库 (G)", "Bibliotheek (G)", "Biblioteka (G)", "Kitaplık (G)", "Библиотека (G)", "المكتبة (G)", "Bibliotek (G)",
];
#[rustfmt::skip]
pub const MODULE_DEVELOP: [&str; LANGUAGES.len()] = [
    "Develop", "Développement (GPU)", "Revelar", "Entwickeln", "Sviluppo", "Revelação", "現像", "현상", "显影", "Ontwikkelen", "Wywoływanie", "Geliştir", "Обработка", "التحميض", "Framkalla",
];
#[rustfmt::skip]
pub const MODULE_STUDIO: [&str; LANGUAGES.len()] = [
    "Layer Studio", "Atelier Multi-Calques", "Estudio de capas", "Ebenenstudio", "Studio livelli", "Estúdio de camadas", "レイヤースタジオ", "레이어 스튜디오", "图层工作室", "Lagenstudio", "Studio warstw", "Katman stüdyosu", "Студия слоёв", "استوديو الطبقات", "Lagerstudio",
];
#[rustfmt::skip]
pub const VIEW_COMPARE: [&str; LANGUAGES.len()] = [
    "Compare (C)", "Mode Comparaison (C)", "Comparar (C)", "Vergleichen (C)", "Confronta (C)", "Comparar (C)", "比較 (C)", "비교 (C)", "比较 (C)", "Vergelijken (C)", "Porównanie (C)", "Karşılaştır (C)", "Сравнение (C)", "مقارنة (C)", "Jämför (C)",
];
#[rustfmt::skip]
pub const VIEW_SURVEY: [&str; LANGUAGES.len()] = [
    "Survey (N)", "Mode Ensemble / Survey (N)", "Encuesta (N)", "Übersicht (N)", "Insieme (N)", "Conjunto (N)", "一覧 (N)", "모아보기 (N)", "概览 (N)", "Overzicht (N)", "Zestawienie (N)", "Toplu görünüm (N)", "Обзор (N)", "مجموعة (N)", "Översikt (N)",
];
#[rustfmt::skip]
pub const LIGHTS_OUT: [&str; LANGUAGES.len()] = [
    "Lights Out", "Éclairage tamisé (Lights Out)", "Apagar luces", "Beleuchtung aus", "Spegni luci", "Apagar luzes", "消灯", "조명 끄기", "关灯", "Lichten uit", "Zgaś światła", "Işıkları kapat", "Выключить свет", "إطفاء الأنوار", "Släck ljuset",
];
#[rustfmt::skip]
pub const SECOND_DISPLAY: [&str; LANGUAGES.len()] = [
    "Secondary Display", "Fenêtre Moniteur Secondaire", "Pantalla secundaria", "Zweiter Bildschirm", "Schermo secondario", "Tela secundária", "セカンドディスプレイ", "보조 화면", "辅助显示器", "Tweede scherm", "Drugi ekran", "İkinci ekran", "Второй дисплей", "شاشة ثانوية", "Andra skärm",
];
#[rustfmt::skip]
pub const WINDOW: [&str; LANGUAGES.len()] = [
    "Window", "Fenêtre", "Ventana", "Fenster", "Finestra", "Janela", "ウインドウ", "윈도우", "窗口", "Venster", "Okno", "Pencere", "Окно", "نافذة", "Fönster",
];
#[rustfmt::skip]
pub const MINIMIZE: [&str; LANGUAGES.len()] = [
    "Minimize", "Placer dans le Dock", "Minimizar", "Im Dock ablegen", "Riduci a icona", "Minimizar", "しまう", "최소화", "最小化", "Minimaliseer", "Minimalizuj", "Simge durumuna küçült", "Свернуть", "تصغير", "Minimera",
];
#[rustfmt::skip]
pub const MAXIMIZE: [&str; LANGUAGES.len()] = [
    "Zoom", "Réduire/agrandir", "Zoom", "Zoomen", "Zoom", "Zoom", "拡大／縮小", "확대/축소", "缩放", "Zoom", "Powiększ", "Büyüt", "Изменить масштаб", "تكبير", "Zooma",
];
#[rustfmt::skip]
pub const FULLSCREEN: [&str; LANGUAGES.len()] = [
    "Full Screen", "Plein écran", "Pantalla completa", "Vollbild", "Schermo intero", "Tela cheia", "フルスクリーン", "전체 화면", "全屏", "Volledig scherm", "Pełny ekran", "Tam ekran", "На весь экран", "ملء الشاشة", "Helskärm",
];
#[rustfmt::skip]
pub const OPEN_SECONDARY: [&str; LANGUAGES.len()] = [
    "Open on Second Display", "Ouvrir sur le 2e écran", "Abrir en segunda pantalla", "Auf zweitem Bildschirm öffnen", "Apri sul secondo schermo", "Abrir na segunda tela", "別のディスプレイで開く", "두 번째 화면에서 열기", "在第二屏幕打开", "Open op tweede scherm", "Otwórz na drugim ekranie", "İkinci ekranda aç", "Открыть на втором экране", "فتح على الشاشة الثانية", "Öppna på andra skärmen",
];
#[rustfmt::skip]
pub const CLOSE_WINDOW: [&str; LANGUAGES.len()] = [
    "Close Window", "Fermer la fenêtre", "Cerrar ventana", "Fenster schließen", "Chiudi finestra", "Fechar janela", "ウインドウを閉じる", "윈도우 닫기", "关闭窗口", "Sluit venster", "Zamknij okno", "Pencereyi kapat", "Закрыть окно", "إغلاق النافذة", "Stäng fönster",
];
#[rustfmt::skip]
pub const HELP: [&str; LANGUAGES.len()] = [
    "Help", "Aide", "Ayuda", "Hilfe", "Aiuto", "Ajuda", "ヘルプ", "도움말", "帮助", "Help", "Pomoc", "Yardım", "Справка", "مساعدة", "Hjälp",
];
#[rustfmt::skip]
pub const SHORTCUTS_HELP: [&str; LANGUAGES.len()] = [
    "Keyboard Shortcuts…", "Raccourcis clavier…", "Atajos de teclado…", "Tastaturkurzbefehle…", "Abbreviazioni da tastiera…", "Atalhos do teclado…", "キーボードショートカット…", "키보드 단축키…", "键盘快捷键…", "Toetscombinaties…", "Skróty klawiszowe…", "Klavye kestirmeleri…", "Сочетания клавиш…", "اختصارات لوحة المفاتيح…", "Kortkommandon…",
];
#[rustfmt::skip]
pub const BUG_REPORT: [&str; LANGUAGES.len()] = [
    "Report a Bug…", "Signaler un bug…", "Informar de un error…", "Fehler melden…", "Segnala un errore…", "Relatar um erro…", "バグを報告…", "버그 신고…", "报告错误…", "Meld een fout…", "Zgłoś błąd…", "Hata bildir…", "Сообщить об ошибке…", "الإبلاغ عن خطأ…", "Rapportera ett fel…",
];

#[test]
fn language_selection() {
    assert_eq!(FILE[index("unknown")], "File");
    assert_eq!(UNDO[index("fr")], "Annuler");
    assert_eq!(WINDOW[index("de")], "Fenster");
    assert_eq!(BUG_REPORT[index("ar")], "الإبلاغ عن خطأ…");
    assert_eq!(BUG_REPORT[index("ja")], "バグを報告…");
}
