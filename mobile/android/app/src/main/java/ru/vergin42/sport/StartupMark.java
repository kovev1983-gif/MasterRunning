package ru.vergin42.sport;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.View;
import android.view.animation.AccelerateDecelerateInterpolator;

/** The three animated strokes of the approved MasterRunning mark. */
final class StartupMark extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path[] strokes = {
        path(45,21.3f,41.1f,48,32.4f,48,34,37),
        path(51.5f,21.3f,47.6f,48,42.5f,48,45.3f,30),
        path(58,21.3f,54.1f,48,49,48,51.8f,30)
    };
    private final int[] colors = {Color.rgb(255,140,101),Color.rgb(255,109,79),Color.rgb(231,82,71)};
    private final ValueAnimator animator = ValueAnimator.ofFloat(-1f,1f);
    private final boolean animated;
    private float phase;

    StartupMark(Context context, boolean animated) {
        super(context);
        this.animated = animated;
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        animator.setDuration(650);
        animator.setRepeatCount(ValueAnimator.INFINITE);
        animator.setRepeatMode(ValueAnimator.REVERSE);
        animator.setInterpolator(new AccelerateDecelerateInterpolator());
        animator.addUpdateListener(value -> { phase = (float)value.getAnimatedValue(); invalidate(); });
    }

    private static Path path(float... coordinates) {
        Path path = new Path();
        path.moveTo(coordinates[0],coordinates[1]);
        for (int i=2;i<coordinates.length;i+=2) path.lineTo(coordinates[i],coordinates[i+1]);
        path.close();
        return path;
    }

    @Override protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        if (animated && ValueAnimator.areAnimatorsEnabled()) {
            animator.start();
            animator.setCurrentPlayTime(325);
        }
    }

    @Override protected void onDetachedFromWindow() {
        animator.cancel();
        super.onDetachedFromWindow();
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float size = Math.min(getWidth(),getHeight());
        canvas.save();
        canvas.translate((getWidth()-size)/2,(getHeight()-size)/2);
        canvas.scale(size/24,size/24);
        canvas.translate(-18,-11);
        canvas.scale(2f/3,2f/3);
        for (int i=0;i<strokes.length;i++) {
            float shift = i == 1 ? -phase : phase;
            canvas.save();
            canvas.translate(.55f*shift,-3.8f*shift);
            paint.setColor(colors[i]);
            canvas.drawPath(strokes[i],paint);
            canvas.restore();
        }
        canvas.restore();
    }
}
