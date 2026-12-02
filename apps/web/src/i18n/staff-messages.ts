/** Phase 9B catalogue: staff invitations, suspension, dual-controlled authenticator reset. */
export const staffEn = {
  'staff.intro':
    'Invite staff by email, suspend or reactivate accounts, and reset a lost authenticator with a second super-admin. Every action needs a reason and is recorded in the audit log.',
  'staff.invite': 'Invite staff member',
  'staff.invite_title': 'Invite a staff member',
  'staff.invite_note':
    'The invitee receives a link valid for 72 hours to set a password, then must set up two-factor authentication before anything else.',
  'staff.full_name': 'Full name',
  'staff.locale': 'Email language',
  'staff.invited_ok': 'Invitation sent.',
  'staff.invitation_pending': 'Invitation pending',
  'staff.reinvite': 'Resend invitation',
  'staff.last_sign_in': 'Last sign-in',
  'staff.never': 'Never',
  'staff.suspend': 'Suspend',
  'staff.suspend_title': 'Suspend {email}',
  'staff.suspend_body':
    'All of their sessions end immediately and they cannot sign in until reactivated.',
  'staff.suspended_ok': 'Account suspended and signed out everywhere.',
  'staff.reactivate': 'Reactivate',
  'staff.reactivate_title': 'Reactivate {email}',
  'staff.reactivated_ok': 'Account reactivated.',
  'staff.activity': 'Activity',
  'staff.reset_request': 'Reset authenticator',
  'staff.reset_request_title': 'Request an authenticator reset for {email}',
  'staff.reset_request_body':
    'Use this only after confirming the person’s identity outside the platform. A second super-admin must approve within 24 hours. Their password stays the same; they must set up a new authenticator at next sign-in.',
  'staff.reset_requested_ok': 'Reset requested. Another super-admin must approve it.',
  'staff.reset_pending_tag': 'Reset pending',
  'staff.resets_title': 'Authenticator resets awaiting approval',
  'staff.resets_empty': 'No reset requests are waiting.',
  'staff.reset_target': 'Staff member',
  'staff.reset_requested_by': 'Requested by',
  'staff.reset_expires': 'Expires',
  'staff.reset_mine': 'Your request: another super-admin must decide.',
  'staff.approve': 'Approve',
  'staff.approve_title': 'Approve authenticator reset for {email}',
  'staff.approve_body':
    'Approving removes their authenticator and recovery codes and signs them out. Confirm with your own authenticator code.',
  'staff.approved_ok': 'Reset approved. The staff member must set up a new authenticator.',
  'staff.reject': 'Reject',
  'staff.reject_title': 'Reject authenticator reset for {email}',
  'staff.rejected_ok': 'Reset request rejected.',
  'staff.totp': 'Your authenticator code',
  'staff.totp_hint': 'The 6-digit code from your own authenticator app. Each code works once.',

  'admin.accept_title': 'Accept your staff invitation',
  'admin.accept_intro':
    'Choose a password for your admin account. Next you will set up two-factor authentication.',
  'admin.accept_submit': 'Set password',
  'admin.accept_done': 'Your password is set. Sign in to set up two-factor authentication.',
  'admin.accept_go_login': 'Go to admin sign-in',

  'admin.security_link': 'My security',
  'admin.security_title': 'My security',
  'admin.security_intro':
    'Recovery codes let you sign in if your authenticator is unavailable. Generating new codes cancels all of your previous ones.',
  'admin.recovery_regenerate': 'Generate new recovery codes',
  'admin.recovery_lost_note':
    'Lost your authenticator and your recovery codes? Ask a super-admin to request an authenticator reset; a second super-admin must approve it.',

  'staff.filter_actor': 'Showing actions by one staff member.',
  'staff.filter_clear': 'Show all actions',

  'error.staff.email_in_use': 'This email address already belongs to an account.',
  'error.staff.not_self': 'You cannot do this to your own account.',
  'error.staff.mfa_reset_not_applicable':
    'This account is not active or has no authenticator to reset.',
  'error.staff.mfa_reset_pending': 'A reset request for this account is already waiting.',
  'error.staff.mfa_reset_second_admin':
    'A different super-admin, not the requester or the account holder, must decide.',
  'error.staff.mfa_reset_expired': 'This request has expired. Create a new one if still needed.',
};

export const staffAr: Record<keyof typeof staffEn, string> = {
  'staff.intro':
    'ادعُ الموظفين عبر البريد الإلكتروني، وأوقف الحسابات أو أعد تفعيلها، وأعد ضبط تطبيق المصادقة المفقود بموافقة مشرف عام ثانٍ. يتطلب كل إجراء سبباً ويُسجَّل في سجل التدقيق.',
  'staff.invite': 'دعوة موظف',
  'staff.invite_title': 'دعوة موظف',
  'staff.invite_note':
    'يتلقى المدعو رابطاً صالحاً لمدة 72 ساعة لتعيين كلمة مرور، ثم يجب عليه إعداد المصادقة الثنائية قبل أي شيء آخر.',
  'staff.full_name': 'الاسم الكامل',
  'staff.locale': 'لغة البريد الإلكتروني',
  'staff.invited_ok': 'تم إرسال الدعوة.',
  'staff.invitation_pending': 'الدعوة معلّقة',
  'staff.reinvite': 'إعادة إرسال الدعوة',
  'staff.last_sign_in': 'آخر تسجيل دخول',
  'staff.never': 'أبداً',
  'staff.suspend': 'إيقاف',
  'staff.suspend_title': 'إيقاف {email}',
  'staff.suspend_body': 'تنتهي جميع جلساته فوراً ولا يمكنه تسجيل الدخول حتى تتم إعادة التفعيل.',
  'staff.suspended_ok': 'تم إيقاف الحساب وتسجيل خروجه من كل الأجهزة.',
  'staff.reactivate': 'إعادة التفعيل',
  'staff.reactivate_title': 'إعادة تفعيل {email}',
  'staff.reactivated_ok': 'تمت إعادة تفعيل الحساب.',
  'staff.activity': 'النشاط',
  'staff.reset_request': 'إعادة ضبط المصادقة',
  'staff.reset_request_title': 'طلب إعادة ضبط تطبيق المصادقة لـ {email}',
  'staff.reset_request_body':
    'استخدم هذا فقط بعد التحقق من هوية الشخص خارج المنصة. يجب أن يوافق مشرف عام ثانٍ خلال 24 ساعة. تبقى كلمة المرور كما هي، ويجب عليه إعداد تطبيق مصادقة جديد عند تسجيل الدخول التالي.',
  'staff.reset_requested_ok': 'تم تقديم الطلب. يجب أن يوافق عليه مشرف عام آخر.',
  'staff.reset_pending_tag': 'إعادة ضبط معلّقة',
  'staff.resets_title': 'طلبات إعادة ضبط المصادقة بانتظار الموافقة',
  'staff.resets_empty': 'لا توجد طلبات بانتظار القرار.',
  'staff.reset_target': 'الموظف',
  'staff.reset_requested_by': 'مقدّم الطلب',
  'staff.reset_expires': 'ينتهي في',
  'staff.reset_mine': 'طلبك: يجب أن يقرر مشرف عام آخر.',
  'staff.approve': 'موافقة',
  'staff.approve_title': 'الموافقة على إعادة ضبط المصادقة لـ {email}',
  'staff.approve_body':
    'تؤدي الموافقة إلى إزالة تطبيق المصادقة ورموز الاسترداد وتسجيل خروجه. أكّد برمز المصادقة الخاص بك.',
  'staff.approved_ok': 'تمت الموافقة. يجب على الموظف إعداد تطبيق مصادقة جديد.',
  'staff.reject': 'رفض',
  'staff.reject_title': 'رفض إعادة ضبط المصادقة لـ {email}',
  'staff.rejected_ok': 'تم رفض الطلب.',
  'staff.totp': 'رمز المصادقة الخاص بك',
  'staff.totp_hint': 'الرمز المكوّن من 6 أرقام من تطبيق المصادقة الخاص بك. كل رمز يعمل مرة واحدة.',

  'admin.accept_title': 'قبول دعوة الموظف',
  'admin.accept_intro': 'اختر كلمة مرور لحسابك الإداري. بعد ذلك ستقوم بإعداد المصادقة الثنائية.',
  'admin.accept_submit': 'تعيين كلمة المرور',
  'admin.accept_done': 'تم تعيين كلمة المرور. سجّل الدخول لإعداد المصادقة الثنائية.',
  'admin.accept_go_login': 'الانتقال إلى تسجيل دخول الإدارة',

  'admin.security_link': 'أماني',
  'admin.security_title': 'أماني',
  'admin.security_intro':
    'تتيح لك رموز الاسترداد تسجيل الدخول إذا لم يكن تطبيق المصادقة متاحاً. يؤدي إنشاء رموز جديدة إلى إلغاء جميع رموزك السابقة.',
  'admin.recovery_regenerate': 'إنشاء رموز استرداد جديدة',
  'admin.recovery_lost_note':
    'فقدت تطبيق المصادقة ورموز الاسترداد؟ اطلب من مشرف عام تقديم طلب إعادة ضبط المصادقة، ويجب أن يوافق عليه مشرف عام ثانٍ.',

  'staff.filter_actor': 'عرض إجراءات موظف واحد.',
  'staff.filter_clear': 'عرض جميع الإجراءات',

  'error.staff.email_in_use': 'عنوان البريد الإلكتروني هذا مرتبط بحساب موجود.',
  'error.staff.not_self': 'لا يمكنك تنفيذ هذا الإجراء على حسابك.',
  'error.staff.mfa_reset_not_applicable':
    'هذا الحساب غير نشط أو ليس لديه تطبيق مصادقة لإعادة ضبطه.',
  'error.staff.mfa_reset_pending': 'يوجد طلب إعادة ضبط معلّق لهذا الحساب.',
  'error.staff.mfa_reset_second_admin':
    'يجب أن يقرر مشرف عام مختلف، ليس مقدّم الطلب ولا صاحب الحساب.',
  'error.staff.mfa_reset_expired': 'انتهت صلاحية هذا الطلب. أنشئ طلباً جديداً إذا لزم الأمر.',
};
