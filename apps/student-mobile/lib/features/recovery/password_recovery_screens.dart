import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

enum RecoveryStep { forgot, verifyEmail, verifyOtp, resetPassword, success }

class PasswordRecoveryFlowScreen extends StatefulWidget {
  final Future<void> Function(String identifier) onRequestForgot;
  final Future<String> Function(String mobile, String otp) onVerifyOtp;
  final Future<void> Function(String token, String newPass, String confirmPass) onResetPassword;
  final VoidCallback onBackToLogin;

  const PasswordRecoveryFlowScreen({
    super.key,
    required this.onRequestForgot,
    required this.onVerifyOtp,
    required this.onResetPassword,
    required this.onBackToLogin,
  });

  @override
  State<PasswordRecoveryFlowScreen> createState() => _PasswordRecoveryFlowScreenState();
}

class _PasswordRecoveryFlowScreenState extends State<PasswordRecoveryFlowScreen> {
  RecoveryStep _step = RecoveryStep.forgot;
  final _identifierController = TextEditingController();
  final _otpController = TextEditingController();
  final _newPassController = TextEditingController();
  final _confirmPassController = TextEditingController();
  String _resetToken = '';
  bool _obscure = true;
  bool _loading = false;
  int _cooldown = 0;
  String? _error;
  Timer? _timer;

  void _startCooldown() {
    _timer?.cancel();
    setState(() => _cooldown = 60);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (_cooldown <= 1) {
        t.cancel();
        setState(() => _cooldown = 0);
      } else {
        setState(() => _cooldown -= 1);
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _identifierController.dispose();
    _otpController.dispose();
    _newPassController.dispose();
    _confirmPassController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Account Recovery')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: switch (_step) {
          RecoveryStep.forgot => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('Enter your registered email or mobile number.'),
                const SizedBox(height: 12),
                TextField(
                  controller: _identifierController,
                  decoration: InputDecoration(
                    labelText: 'Email or Mobile',
                    border: const OutlineInputBorder(),
                    errorText: _error,
                  ),
                ),
                const SizedBox(height: 16),
                ElevatedButton(
                  onPressed: _loading
                      ? null
                      : () async {
                          setState(() => _loading = true);
                          try {
                            final id = _identifierController.text.trim();
                            await widget.onRequestForgot(id);
                            _startCooldown();
                            setState(() => _step = id.contains('@')
                                ? RecoveryStep.verifyEmail
                                : RecoveryStep.verifyOtp);
                          } catch (e) {
                            setState(() => _error = e.toString());
                          } finally {
                            if (mounted) setState(() => _loading = false);
                          }
                        },
                  child: const Text('Continue'),
                ),
                TextButton(onPressed: widget.onBackToLogin, child: const Text('Back to login')),
              ],
            ),
          RecoveryStep.verifyEmail => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('If an eligible verified account exists, check your email for a reset link.'),
                const SizedBox(height: 16),
                OutlinedButton(
                  onPressed: _cooldown > 0
                      ? null
                      : () async {
                          await widget.onRequestForgot(_identifierController.text.trim());
                          _startCooldown();
                        },
                  child: Text(_cooldown > 0 ? 'Resend in ${_cooldown}s' : 'Resend Email'),
                ),
              ],
            ),
          RecoveryStep.verifyOtp => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextField(
                  controller: _otpController,
                  keyboardType: TextInputType.number,
                  maxLength: 6,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: InputDecoration(
                    labelText: '6-digit Recovery OTP',
                    border: const OutlineInputBorder(),
                    errorText: _error,
                  ),
                ),
                ElevatedButton(
                  onPressed: _loading
                      ? null
                      : () async {
                          setState(() => _loading = true);
                          try {
                            _resetToken = await widget.onVerifyOtp(
                              _identifierController.text.trim(),
                              _otpController.text.trim(),
                            );
                            setState(() => _step = RecoveryStep.resetPassword);
                          } catch (e) {
                            setState(() => _error = e.toString());
                          } finally {
                            if (mounted) setState(() => _loading = false);
                          }
                        },
                  child: const Text('Verify OTP'),
                ),
              ],
            ),
          RecoveryStep.resetPassword => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('Minimum 12 characters. Passphrases are encouraged.'),
                const SizedBox(height: 12),
                TextField(
                  controller: _newPassController,
                  obscureText: _obscure,
                  decoration: InputDecoration(
                    labelText: 'New Password',
                    border: const OutlineInputBorder(),
                    suffixIcon: IconButton(
                      icon: Icon(_obscure ? Icons.visibility : Icons.visibility_off),
                      onPressed: () => setState(() => _obscure = !_obscure),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _confirmPassController,
                  obscureText: _obscure,
                  decoration: InputDecoration(
                    labelText: 'Confirm Password',
                    border: const OutlineInputBorder(),
                    errorText: _error,
                  ),
                ),
                const SizedBox(height: 16),
                ElevatedButton(
                  onPressed: _loading
                      ? null
                      : () async {
                          setState(() => _loading = true);
                          try {
                            await widget.onResetPassword(
                              _resetToken,
                              _newPassController.text,
                              _confirmPassController.text,
                            );
                            setState(() => _step = RecoveryStep.success);
                          } catch (e) {
                            setState(() => _error = e.toString());
                          } finally {
                            if (mounted) setState(() => _loading = false);
                          }
                        },
                  child: const Text('Update Password'),
                ),
              ],
            ),
          RecoveryStep.success => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('Password updated successfully. All previous sessions have been signed out.'),
                const SizedBox(height: 16),
                ElevatedButton(onPressed: widget.onBackToLogin, child: const Text('Return to Login')),
              ],
            ),
        },
      ),
    );
  }
}
