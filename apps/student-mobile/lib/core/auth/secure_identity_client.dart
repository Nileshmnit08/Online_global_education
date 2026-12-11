/// Secure Identity Client Contract for Flutter Mobile Apps
/// (Student, Parent, and Tutor Apps).
///
/// Refresh tokens MUST be stored in platform-secure storage
/// (iOS Keychain / Android Keystore via flutter_secure_storage),
/// never in SharedPreferences or unencrypted local files.
abstract class SecureTokenStorage {
  Future<void> writeRefreshToken(String token);
  Future<String?> readRefreshToken();
  Future<void> clearTokens();
}

class MobileIdentitySessionManager {
  final SecureTokenStorage tokenStorage;
  String? _inMemoryAccessToken;
  String? _activeRoleContext;

  MobileIdentitySessionManager({required this.tokenStorage});

  String? get accessToken => _inMemoryAccessToken;
  String? get activeRoleContext => _activeRoleContext;

  Future<void> saveSession({
    required String accessToken,
    required String refreshToken,
  }) async {
    _inMemoryAccessToken = accessToken;
    await tokenStorage.writeRefreshToken(refreshToken);
  }

  void switchRoleContext(String roleKey) {
    _activeRoleContext = roleKey;
  }

  Future<void> clearSession() async {
    _inMemoryAccessToken = null;
    _activeRoleContext = null;
    await tokenStorage.clearTokens();
  }
}
