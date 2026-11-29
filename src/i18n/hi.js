/**
 * Bolti Diary — Hindi (hi-IN) string table
 *
 * All user-visible strings are keyed here so a second language can be added
 * later by supplying a parallel file and switching in src/i18n/index.js.
 *
 * Params are denoted by {key} in the template strings.
 */

/** @type {Record<string, string>} */
const hi = {
  /* ── App shell ──────────────────────────────────────────────── */
  app_name: 'बोलती डायरी',
  app_tagline: 'आपका काम • आपकी कमाई • आपकी आवाज़',
  lang_badge: 'हिंदी',
  nav_home: 'होम',
  nav_history: 'इतिहास',
  nav_statement: 'हिसाब पर्ची',

  /* ── Mic button / listening ──────────────────────────────────── */
  mic_label: 'बोलकर दर्ज करें',
  mic_listening: 'सुन रहा हूँ…',
  mic_speaking: 'बोल रहा हूँ…',
  mic_processing: 'समझ रहा हूँ…',
  mic_tap_hint: 'बटन दबाकर बोलें।',
  mic_examples_toggle: 'उदाहरण',
  mic_examples_intro: 'उदा. बोलें:',
  mic_example_1: '"आज 550 रुपये की दिहाड़ी की"',
  mic_example_2: '"शर्मा जी ने 300 रुपये दिए"',
  mic_example_3: '"कितने पैसे बाकी हैं?"',
  mic_tap_to_stop: 'फिर से टैप करें — रोकने के लिए',

  /* ── Typed fallback ──────────────────────────────────────────── */
  type_input_placeholder: 'यहाँ टाइप करें…',
  type_input_send: 'भेजें',
  type_input_hint: 'आवाज़ नहीं? टाइप करके भी दर्ज कर सकते हैं।',

  /* ── Confirmation card ───────────────────────────────────────── */
  confirm_title_work: 'काम दर्ज होगा',
  confirm_title_payment: 'भुगतान दर्ज होगा',
  confirm_title_advance: 'पेशगी दर्ज होगी',
  confirm_btn_save: 'दर्ज करें',
  confirm_btn_edit: 'बदलें',
  confirm_btn_cancel: 'रद्द करें',
  confirm_field_amount: 'राशि',
  confirm_field_date: 'तारीख़',
  confirm_field_site: 'साइट / ठेकेदार',
  confirm_field_hours: 'घंटे',
  confirm_field_note: 'नोट',
  confirm_field_type: 'प्रकार',

  /* ── Readback speech for confirmation ───────────────────────── */
  readback_work: 'आपने {date} को {site}₹{amount} की मजदूरी की। क्या मैं इसे दर्ज कर दूँ?',
  readback_work_no_site: 'आपने {date} को ₹{amount} की मजदूरी की। क्या मैं इसे दर्ज कर दूँ?',
  readback_payment: '{site}ने आपको {date} को ₹{amount} दिए। क्या मैं इसे दर्ज कर दूँ?',
  readback_payment_no_site: '{date} को ₹{amount} का भुगतान मिला। क्या मैं इसे दर्ज कर दूँ?',
  readback_advance: '{date} को ₹{amount} की पेशगी मिली। क्या मैं इसे दर्ज कर दूँ?',

  /* ── After save ─────────────────────────────────────────────── */
  saved_work: 'दर्ज हो गया। बाकी राशि ₹{pending}।',
  saved_payment: 'दर्ज हो गया। बाकी राशि ₹{pending}।',
  saved_advance: 'दर्ज हो गया। बाकी राशि ₹{pending}।',
  saved_settled: 'दर्ज हो गया। हिसाब बराबर है।',
  saved_advance_outstanding: 'दर्ज हो गया। ₹{pending} का एडवांस बाकी है।',

  /* ── Query answers (spoken + shown) ─────────────────────────── */
  query_earned_answer: 'आपकी कुल कमाई ₹{amount} है।',
  query_earned_zero: 'अभी कोई कमाई दर्ज नहीं है।',
  query_received_answer: 'आपको अब तक ₹{amount} मिले हैं।',
  query_received_zero: 'अभी कोई भुगतान दर्ज नहीं है।',
  query_pending_owed: 'आपके ₹{amount} अभी भी बाकी हैं।',
  query_pending_settled: 'हिसाब बराबर है। कुछ बाकी नहीं।',
  query_pending_advance: '₹{amount} का एडवांस आपसे बाकी है।',
  query_days_answer: 'आपने {days} दिन काम किया है।',
  query_days_zero: 'अभी कोई काम दर्ज नहीं है।',

  /* ── Clarification questions ─────────────────────────────────── */
  clarify_missing: 'समझ नहीं आया, फिर से बोलिए',
  clarify_amount_missing: 'कितने रुपये?',
  clarify_amount_multiple: 'कितने रुपये, एक बार बताइए',
  clarify_intent_ambiguous: 'कमाई हुई या पैसे मिले?',
  clarify_intent_unclear: 'मैं समझा नहीं। कमाई, भुगतान या पेशगी — क्या दर्ज करें?',
  clarify_date_missing: 'तारीख़ समझ नहीं आई। आज या कल बताइए।',
  clarify_listen_again: 'फिर से बोलें',
  clarify_btn_work: 'कमाई',
  clarify_btn_payment: 'मिला पैसा',
  clarify_btn_advance: 'पेशगी',
  debug_voice_title: 'आवाज़ की जाँच',
  debug_last_interim: 'अधूरा वाक्य',
  debug_last_final: 'आख़िरी वाक्य',
  debug_parsed_intent: 'पहचाना गया इरादा',
  debug_needs_clarification: 'स्पष्टीकरण चाहिए',
  debug_flow_state: 'प्रवाह स्थिति',
  debug_listen_context: 'सुनने की स्थिति',
  debug_is_speaking: 'बोल रहा है',
  debug_last_speech_error: 'आवाज़ की आख़िरी त्रुटि',

  /* ── Conversational partner mode ─────────────────────────────── */
  partner_greeting: 'नमस्ते, बोलिए',
  partner_speak_again: 'ठीक है, फिर से बोलिए',
  partner_anything_else: 'और कुछ?',
  partner_silence_help: 'बोलिए, जैसे: आज 350 रुपये काम किया',
  confirm_unclear_retry: 'कृपया साफ़ बोलें, हाँ या नहीं।',
  voice_navigate_home: 'होम स्क्रीन पर जा रहे हैं।',
  voice_navigate_history: 'इतिहास दिखा रहा हूँ।',
  voice_navigate_statement: 'हिसाब पर्ची दिखा रहा हूँ।',
  history_voice_entry: '{date} को {site} पर {type} के {amount} रुपये दर्ज हुए।',
  history_voice_no_site: 'बिना साइट के',
  history_voice_empty: 'अभी कोई प्रविष्टि दर्ज नहीं है।',
  history_voice_delete_screen: 'हटाने के लिए स्क्रीन पर हटाएँ बटन दबाएँ।',
  large_amount_second_check: '{amount} रुपये। पक्का? हाँ बोलिए। {amount} रुपये।',
  large_amount_cancelled: 'ठीक है, यह प्रविष्टि रद्द कर दी।',
  large_amount_voice_confirmation: 'बड़ी राशि है — बोलकर पुष्टि के लिए दो बार साफ़ "हाँ" कहें।',

  /* ── Warnings shown on confirmation card ────────────────────── */
  warning_date_assumed_yesterday: 'तारीख़: कल मानी गई है',
  warning_date_assumed_past: 'तारीख़: दो दिन पहले मानी गई है',
  warning_no_currency_word: 'राशि में "रुपये" नहीं बोला — सही है?',
  warning_large_amount: '₹{amount} बड़ी राशि है। क्या यही सही है?',

  /* ── Errors / banners ────────────────────────────────────────── */
  error_mic_denied: 'माइक की अनुमति नहीं मिली। ब्राउज़र सेटिंग में जाकर माइक की अनुमति दें, फिर पेज रीफ्रेश करें।',
  error_no_mic: 'माइक नहीं मिला। डिवाइस में माइक लगा है? अनुमति जाँचें।',
  error_no_speech: 'आवाज़ सुनाई नहीं दी। फिर से बोलें।',
  error_network: 'इंटरनेट नहीं है। आवाज़ पहचान के लिए नेट चाहिए।',
  error_unknown: 'कुछ गड़बड़ हुई। फिर से कोशिश करें।',
  error_unsupported: 'यह ब्राउज़र आवाज़ नहीं समझता। Chrome (Android) पर खोलें। नीचे टाइप करके भी दर्ज कर सकते हैं।',
  error_save_failed: 'दर्ज नहीं हुआ: {reason}',
  notice_no_hindi_voice: 'आवाज़ वाला जवाब नहीं मिलेगा — हिंदी आवाज़ इस डिवाइस में नहीं है। लेकिन सब कुछ दिखेगा।',
  notice_not_persistent: 'ध्यान दें: रिकॉर्ड इस डिवाइस पर सेव नहीं हो सकते।',

  /* ── Entry type labels ───────────────────────────────────────── */
  type_work: 'मजदूरी',
  type_payment: 'भुगतान',
  type_advance: 'पेशगी',

  /* ── Financial summary cards ────────────────────────────────── */
  card_earned_label: 'कुल कमाई',
  card_earned_sub: 'कुल काम की राशि',
  card_received_label: 'प्राप्त राशि',
  card_received_sub: 'नकद + पेशगी',
  card_pending_label: 'बाकी राशि',
  card_pending_sub: 'लेना शेष',
  card_pending_sub_settled: 'हिसाब बराबर',
  card_pending_sub_advance: 'एडवांस बकाया',
  summary_title: 'कुल हिसाब',

  /* ── Recent activity ─────────────────────────────────────────── */
  activity_title: 'हाल की गतिविधियाँ',
  empty_state_title: 'अभी कोई प्रविष्टि नहीं है',
  empty_state_desc: 'ऊपर दिए गए माइक बटन पर टैप करें और बोलकर अपना काम या मजदूरी दर्ज करें।',

  /* ── Edit form ───────────────────────────────────────────────── */
  edit_title: 'प्रविष्टि बदलें',
  edit_type_label: 'प्रकार',
  edit_amount_label: 'राशि (₹)',
  edit_amount_placeholder: 'जैसे 350',
  edit_date_label: 'तारीख़',
  edit_site_label: 'साइट / ठेकेदार (वैकल्पिक)',
  edit_site_placeholder: 'जैसे शर्मा जी',
  edit_note_label: 'नोट (वैकल्पिक)',
  edit_note_placeholder: 'कोई और जानकारी',
  edit_hours_label: 'घंटे (वैकल्पिक)',
  edit_hours_placeholder: 'जैसे 8',
  edit_btn_save: 'सेव करें',
  edit_btn_cancel: 'रद्द करें',
  edit_error_amount: 'राशि सही नहीं है। पूरा अंक दर्ज करें।',
  edit_error_date: 'तारीख़ सही नहीं है।',

  /* ── History screen ─────────────────────────────────────────── */
  history_title: 'काम और भुगतान का इतिहास',
  history_empty_title: 'अभी कोई इतिहास नहीं है',
  history_empty_desc: 'होम स्क्रीन पर जाकर बोलकर या टाइप करके अपना पहला काम या भुगतान दर्ज करें।',
  history_type_work: 'काम',
  history_type_payment: 'भुगतान मिला',
  history_type_advance: 'एडवांस',
  history_btn_edit: 'बदलें',
  history_btn_delete: 'हटाएँ',
  history_delete_confirm_q: 'क्या आप सच में हटाना चाहते हैं?',
  history_delete_confirm_yes: 'हाँ, हटाएँ',
  history_delete_confirm_no: 'नहीं, रहने दें',
  history_backup_download: 'बैकअप डाउनलोड करें',
  history_backup_restore: 'बैकअप से वापस लाएँ',
  history_import_confirm_q: 'फ़ाइल में {count} प्रविष्टियाँ मिली हैं। क्या वर्तमान डेटा बदलकर इन्हें वापस लाएँ?',
  history_import_confirm_yes: 'हाँ, वापस लाएँ',
  history_import_confirm_no: 'रद्द करें',
  history_import_success: '{count} प्रविष्टियाँ सफलतापूर्वक वापस आ गईं।',
  history_import_error: 'फ़ाइल सही नहीं है: {reason}',

  /* ── Statement screen ───────────────────────────────────────── */
  statement_title: 'मज़दूरी विवरण',
  statement_generated_on: 'तैयार करने की तारीख़: {date}',
  statement_site_filter_label: 'साइट / ठेकेदार चुनें',
  statement_site_all: 'सभी साइटें',
  statement_total_earned: 'कुल कमाई',
  statement_total_received: 'प्राप्त राशि',
  statement_payments_line: 'भुगतान मिला',
  statement_advances_line: 'एडवांस मिला',
  statement_pending_label: 'बाकी राशि',
  statement_pending_owed: 'लेना शेष (मज़दूर को मिलना बाकी)',
  statement_pending_settled: 'हिसाब बराबर (कुछ बाकी नहीं)',
  statement_pending_advance: 'एडवांस बकाया (मज़दूर ने ज़्यादा लिया)',
  statement_table_date: 'तारीख़',
  statement_table_type: 'प्रकार',
  statement_table_site: 'साइट / नोट',
  statement_table_amount: 'राशि',
  statement_empty: 'इस चयन के लिए कोई प्रविष्टि नहीं है।',
  statement_disclaimer: 'अस्वीकरण: यह विवरण मज़दूर द्वारा स्वयं दर्ज किया गया है। इसकी स्वतंत्र रूप से पुष्टि नहीं हुई है और यह कोई कानूनी प्रमाणपत्र नहीं है।',
  statement_print_btn: 'प्रिंट / PDF',

  /* ── Stage B: Picture-first tiles, confirmation, guide ───────── */
  tile_earned_label: 'कमाई',
  tile_received_label: 'मिले',
  tile_pending_label: 'बाकी',
  tile_speak_earned: 'आपकी कुल कमाई {amount} रुपये है।',
  tile_speak_received: 'आपको अब तक {amount} रुपये मिले हैं।',
  tile_speak_pending_owed: 'आपके {amount} रुपये बाकी हैं।',
  tile_speak_pending_settled: 'हिसाब बराबर है। कुछ बाकी नहीं।',
  tile_speak_pending_advance: '{amount} रुपये का एडवांस आपसे बाकी है।',
  tile_speak_btn_label: '{label} सुनें',
  confirm_btn_short_save: 'दर्ज',
  confirm_btn_short_cancel: 'रद्द',
  confirm_speak_repeat: 'दोबारा सुनें',
  guide_title: 'कैसे इस्तेमाल करें',
  guide_step_1: 'माइक दबाएँ',
  guide_step_2: 'काम या पैसे बोलें',
  guide_step_3: 'सही लगे तो "हाँ" बोलें',
  guide_dismiss: 'समझ गया',
  guide_speak_all: 'माइक दबाएँ, अपना काम या मिले पैसे बोलें, और सही लगे तो हाँ बोलें।',
  guide_listen_btn: 'सुनें',
};

export default hi;
