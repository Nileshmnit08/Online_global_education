import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

enum VerificationState { pending, verified }

class VerificationStatusChip extends StatelessWidget {
  final String label;
  final VerificationState status;

  const VerificationStatusChip({
    super.key,
    required this.label,
    required this.status,
  });

  @override
  Widget build(BuildContext context) {
    final isVerified = status == VerificationState.verified;
    return Semantics(
      label: '$label: ${isVerified ? 'Verified' : 'Verification Pending'}',
      child: Chip(
        avatar: Icon(
          isVerified ? Icons.check_circle : Icons.hourglass_top,
          size: 16,
          color: isVerified ? Colors.green.shade800 : Colors.amber.shade800,
        ),
        label: Text('$label: ${isVerified ? 'Verified' : 'Pending'}'),
        backgroundColor: isVerified ? Colors.green.shade50 : Colors.amber.shade50,
      ),
    );
  }
}

class MobileOtpVerificationScreen extends StatefulWidget {
  final String mobileNumber;
  final VerificationState status;
  final int cooldownSeconds;
  final Future<void> Function(String otp) onVerifyOtp;
  final Future<void> Function(String? updatedMobile) onResendOtp;

  const MobileOtpVerificationScreen({
    super.key,
    required this.mobileNumber,
    required this.status,
    this.cooldownSeconds = 60,
    required this.onVerifyOtp,
    required this.onResendOtp,
  });

  @override
  State<MobileOtpVerificationScreen> createState() => _MobileOtpVerificationScreenState();
}

class _MobileOtpVerificationScreenState extends State<MobileOtpVerificationScreen> {
  final _otpController = TextEditingController();
  int _remainingCooldown = 0;
  bool _loading = false;
  String? _error;
  Timer? _timer;

  void _startCooldown() {
    _timer?.cancel();
    setState(() => _remainingCooldown = widget.cooldownSeconds);
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (_remainingCooldown <= 1) {
        timer.cancel();
        setState(() => _remainingCooldown = 0);
      } else {
        setState(() => _remainingCooldown -= 1);
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _otpController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Verify Mobile Number')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            VerificationStatusChip(label: 'Mobile', status: widget.status),
            const SizedBox(height: 16),
            Text('Enter the 6-digit OTP sent to ${widget.mobileNumber}'),
            const SizedBox(height: 16),
            TextField(
              controller: _otpController,
              keyboardType: TextInputType.number,
              maxLength: 6,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: InputDecoration(
                labelText: '6-digit OTP',
                border: const OutlineInputBorder(),
                errorText: _error,
              ),
            ),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: _loading
                  ? null
                  : () async {
                      setState(() {
                        _loading = true;
                        _error = null;
                      });
                      try {
                        await widget.onVerifyOtp(_otpController.text.trim());
                      } catch (e) {
                        setState(() => _error = e.toString());
                      } finally {
                        if (mounted) setState(() => _loading = false);
                      }
                    },
              child: Text(_loading ? 'Verifying...' : 'Verify'),
            ),
            TextButton(
              onPressed: (_loading || _remainingCooldown > 0)
                  ? null
                  : () async {
                      await widget.onResendOtp(null);
                      _startCooldown();
                    },
              child: Text(
                _remainingCooldown > 0
                    ? 'Resend OTP in ${_remainingCooldown}s'
                    : 'Resend OTP',
              ),
            ),
          ],
        ),
      ),
    );
  }
}
